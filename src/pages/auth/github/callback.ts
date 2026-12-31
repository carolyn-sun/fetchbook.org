import type { APIRoute } from "astro";
import { sanitizeReturnTo, signSessionToken } from "../../../utils/auth";
import { typedEnv as env } from "../../../utils/env";

const textError = (message: string, status: number) =>
	new Response(message, {
		status,
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});

export const GET: APIRoute = async ({ url, redirect, cookies }) => {
	const code = url.searchParams.get("code");
	if (!code) return textError("Missing code parameter", 400);

	const state = url.searchParams.get("state");
	const storedState = cookies.get("github_oauth_state")?.value;
	if (!state) {
		return textError(
			"Missing state parameter (CSRF protection blocked the login).",
			400,
		);
	}
	if (!storedState) {
		return textError(
			"Missing OAuth state cookie. Please restart the login flow.",
			400,
		);
	}
	if (state !== storedState) {
		return textError(
			"OAuth state mismatch (CSRF protection blocked the login). Please restart the login flow.",
			400,
		);
	}

	// State is valid; delete the cookie as it is single-use
	cookies.delete("github_oauth_state", { path: "/" });

	const returnTo = sanitizeReturnTo(cookies.get("github_oauth_return")?.value);
	cookies.delete("github_oauth_return", { path: "/" });

	let tokenRes: Response;
	try {
		tokenRes = await fetch("https://github.com/login/oauth/access_token", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
				"User-Agent": "fetchbook-app",
			},
			body: JSON.stringify({
				client_id: env.GITHUB_CLIENT_ID,
				client_secret: env.GITHUB_CLIENT_SECRET,
				code,
			}),
		});
	} catch (err) {
		console.error("Failed to contact GitHub OAuth endpoint:", err);
		return textError("Failed to contact GitHub OAuth endpoint", 502);
	}

	if (!tokenRes.ok) {
		let errBody = "";
		try {
			errBody = (await tokenRes.text()).slice(0, 300);
		} catch {
			// Ignore body read errors
		}
		console.error(
			`GitHub OAuth token exchange failed (HTTP ${tokenRes.status}): ${errBody}`,
		);
		return textError(
			`GitHub OAuth token exchange failed (HTTP ${tokenRes.status}). Please restart the login flow.`,
			400,
		);
	}

	let tokenData: any;
	try {
		tokenData = await tokenRes.json();
	} catch {
		return textError(
			"Invalid response from GitHub when fetching access token",
			502,
		);
	}
	if (!tokenData.access_token) {
		console.error(
			"GitHub OAuth token exchange returned no access_token:",
			tokenData.error || "unknown",
		);
		return textError("Failed to get access token from GitHub", 400);
	}

	let userRes: Response;
	try {
		userRes = await fetch("https://api.github.com/user", {
			headers: {
				Authorization: `Bearer ${tokenData.access_token}`,
				"User-Agent": "fetchbook-app",
			},
		});
	} catch (err) {
		console.error("Failed to contact GitHub user API:", err);
		return textError("Failed to contact GitHub user API", 502);
	}

	if (!userRes.ok) {
		console.error(`GitHub user API failed (HTTP ${userRes.status})`);
		return textError(
			`Failed to get user data from GitHub API (HTTP ${userRes.status})`,
			400,
		);
	}

	let userData: any;
	try {
		userData = await userRes.json();
	} catch {
		return textError("Invalid response from GitHub user API", 502);
	}

	const username = userData.login;
	const githubId = userData.id;

	if (!username || typeof githubId !== "number") {
		return textError("GitHub account has no valid login", 400);
	}

	// If the user has renamed their GitHub account, update all their devices
	await env.DB.prepare(
		"UPDATE devices SET username = ? WHERE github_id = ? AND username != ?",
	)
		.bind(username, githubId, username)
		.run();

	// Backfill github_id for existing devices that only have username
	await env.DB.prepare(
		"UPDATE devices SET github_id = ? WHERE username = ? AND github_id IS NULL",
	)
		.bind(githubId, username)
		.run();

	const token = await signSessionToken(
		{ username, github_id: githubId },
		env.JWT_SECRET,
	);

	cookies.set("auth_token", token, {
		httpOnly: true,
		secure: url.protocol === "https:",
		path: "/",
		maxAge: 60 * 60 * 24 * 7,
		sameSite: "lax",
	});

	const response = redirect(returnTo);
	response.headers.set("Cache-Control", "no-store");
	return response;
};
