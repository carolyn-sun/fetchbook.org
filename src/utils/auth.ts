import { sign, verify } from "hono/jwt";

export interface AuthUser {
	username: string;
	github_id: number;
}

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const CLI_TTL_SECONDS = 60 * 60 * 24 * 365 * 10; // 10 years

export async function signSessionToken(
	user: AuthUser,
	secret: string,
): Promise<string> {
	return sign(
		{
			username: user.username,
			github_id: user.github_id,
			scope: "session",
			exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
		},
		secret,
		"HS256",
	);
}

export async function signCliToken(
	user: AuthUser,
	secret: string,
): Promise<string> {
	return sign(
		{
			username: user.username,
			github_id: user.github_id,
			scope: "cli",
			exp: Math.floor(Date.now() / 1000) + CLI_TTL_SECONDS,
		},
		secret,
		"HS256",
	);
}

export async function verifySessionToken(
	token: string,
	secret: string,
): Promise<AuthUser | null> {
	try {
		const payload = await verify(token, secret, "HS256");
		if (!payload || typeof payload.username !== "string") {
			return null;
		}
		// Explicitly reject CLI tokens from being used as web session cookies
		if (payload.scope === "cli") {
			return null;
		}
		return {
			username: payload.username,
			github_id: typeof payload.github_id === "number" ? payload.github_id : 0,
		};
	} catch {
		return null;
	}
}

export async function verifyCliToken(
	token: string,
	secret: string,
): Promise<AuthUser | null> {
	try {
		const payload = await verify(token, secret, "HS256");
		if (!payload || typeof payload.username !== "string") {
			return null;
		}
		// Reject web session cookies from being used as CLI bearer tokens
		if (payload.scope === "session") {
			return null;
		}
		return {
			username: payload.username,
			github_id: typeof payload.github_id === "number" ? payload.github_id : 0,
		};
	} catch {
		return null;
	}
}

/**
 * Returns a SQL WHERE fragment and bind parameters that match all devices
 * owned by the user, including legacy rows where github_id is NULL.
 */
export function buildOwnershipFilter(user: AuthUser): {
	clause: string;
	params: (string | number)[];
} {
	if (user.github_id) {
		return {
			clause: "(github_id = ? OR (github_id IS NULL AND username = ?))",
			params: [user.github_id, user.username],
		};
	}
	return {
		clause: "username = ?",
		params: [user.username],
	};
}

/**
 * Validates that a returnTo URL is a safe relative path on this origin.
 */
export function sanitizeReturnTo(value: string | null | undefined): string {
	if (!value || !value.startsWith("/") || value.startsWith("//")) {
		return "/";
	}
	// Prevent backslash open-redirect tricks (e.g. /\evil.com)
	if (value.includes("\\")) {
		return "/";
	}
	return value;
}
