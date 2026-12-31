import type { APIRoute } from "astro";
import { sanitizeReturnTo, signSessionToken } from "../../../utils/auth";
import { typedEnv as env } from "../../../utils/env";

export const GET: APIRoute = async ({ url, redirect, cookies }) => {
	const code = url.searchParams.get("code");
	if (!code) return new Response("Missing code parameter", { status: 400 });

	const state = url.searchParams.get("state");
	const storedState = cookies.get("github_oauth_state")?.value;
	if (!state || !storedState || state !== storedState) {
		return new Response(
			"Invalid or missing state parameter (CSRF protection blocked the login).",
			{ status: 400 },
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
			},
			body: JSON.stringify({
				client_id: env.GITHUB_CLIENT_ID,
				client_secret: env.GITHUB_CLIENT_SECRET,
				code,
			}),
		});
	} catch {
		return new Response("Failed to contact GitHub OAuth endpoint", {
			status: 502,
		});
	}

	if (!tokenRes.ok) {
		try {
			await tokenRes.text();
		} catch {
			// Ignore body read errors
		}
		return new Response(
			"GitHub OAuth token exchange failed. Please restart the login flow.",
			{ status: 400 },
		);
	}

	let tokenData: any;
	try {
		tokenData = await tokenRes.json();
	} catch {
		return new Response(
			"Invalid response from GitHub when fetching access token",
			{ status: 502 },
		);
	}
	if (!tokenData.access_token) {
		return new Response("Failed to get access token from GitHub", {
			status: 400,
		});
	}

	let userRes: Response;
	try {
		userRes = await fetch("https://api.github.com/user", {
			headers: {
				Authorization: `Bearer ${tokenData.access_token}`,
				"User-Agent": "fetchbook-app",
			},
		});
	} catch {
		return new Response("Failed to contact GitHub user API", { status: 502 });
	}

	if (!userRes.ok) {
		return new Response("Failed to get user data from GitHub API", {
			status: 400,
		});
	}

	let userData: any;
	try {
		userData = await userRes.json();
	} catch {
		return new Response("Invalid response from GitHub user API", {
			status: 502,
		});
	}

	const username = userData.login;
	const githubId = userData.id;

	if (!username || typeof githubId !== "number") {
		return new Response("GitHub account has no valid login", { status: 400 });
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

	return redirect(returnTo);
};
