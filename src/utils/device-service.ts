import type { D1Database } from "@cloudflare/workers-types";
import { type AuthUser, buildOwnershipFilter } from "./auth";
import {
	normalizeJSON,
	parseTextInfo,
	sanitizeDeviceInfo,
	stripBom,
} from "./fastfetch";

export const MAX_PAYLOAD_BYTES = 100_000;
export const MAX_DEVICES_PER_USER = 50;

export interface ParsedDevicePayload {
	sanitized: Record<string, any>;
	sanitizedRaw: any;
	isPublicOverride?: boolean;
}

/**
 * Parses and sanitizes raw fastfetch payload (JSON string, array, object, or plain text).
 * Sanitizes raw data BEFORE normalization so sensitive fields cannot leak into formatted strings.
 */
export function parseAndSanitizePayload(
	input: unknown,
): { ok: true; data: ParsedDevicePayload } | { ok: false; error: string } {
	let rawObj: any = null;
	let deviceInfo: any;
	let isPublicOverride: boolean | undefined;

	if (typeof input === "string") {
		const cleaned = stripBom(input);
		try {
			rawObj = JSON.parse(cleaned);
		} catch {
			deviceInfo = parseTextInfo(cleaned);
		}
	} else if (Array.isArray(input)) {
		rawObj = input;
	} else if (input && typeof input === "object") {
		const obj = input as Record<string, any>;
		if ("is_public" in obj) {
			isPublicOverride = Boolean(obj.is_public);
		}
		const { username: _u, is_public: _p, ...rest } = obj;
		rawObj = Object.keys(rest).length ? rest : obj;
	} else {
		return {
			ok: false,
			error: "Invalid payload shape. Expected JSON object, array, or string.",
		};
	}

	let sanitizedRaw: any = null;
	if (rawObj !== null) {
		// Sanitize raw object FIRST to strip sensitive modules & hardware serials before formatting
		sanitizedRaw = sanitizeDeviceInfo(rawObj);
		deviceInfo = normalizeJSON(sanitizedRaw);
	}

	const sanitized = sanitizeDeviceInfo(deviceInfo);

	if (
		!sanitized ||
		typeof sanitized !== "object" ||
		Object.keys(sanitized).length === 0 ||
		(!sanitized.OS && !sanitized["User@Host"])
	) {
		return {
			ok: false,
			error:
				'Invalid device metadata. Please ensure you are sending valid full JSON output from "fastfetch --format json".',
		};
	}

	return {
		ok: true,
		data: {
			sanitized,
			sanitizedRaw,
			isPublicOverride,
		},
	};
}

export async function saveUserDevice(params: {
	db: D1Database;
	user: AuthUser;
	sanitized: Record<string, any>;
	sanitizedRaw: any;
	isPublic: boolean;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
	const { db, user, sanitized, sanitizedRaw, isPublic } = params;
	const ownership = buildOwnershipFilter(user);

	// Resolve the canonical latest username for this github_id if available
	// (prevents stale CLI tokens from writing old usernames after a GitHub rename)
	let resolvedUsername = user.username;
	if (user.github_id) {
		const existingUser = (await db
			.prepare(
				"SELECT username FROM devices WHERE github_id = ? ORDER BY id DESC LIMIT 1",
			)
			.bind(user.github_id)
			.first()) as { username?: string } | null;
		if (existingUser?.username) {
			resolvedUsername = existingUser.username;
		}
	}

	const countRes = await db
		.prepare(`SELECT COUNT(*) as count FROM devices WHERE ${ownership.clause}`)
		.bind(...ownership.params)
		.first();
	const count = Number((countRes as any)?.count) || 0;
	if (count >= MAX_DEVICES_PER_USER) {
		return {
			ok: false,
			status: 403,
			error: `You have reached the maximum limit of ${MAX_DEVICES_PER_USER} devices. Please delete some before uploading more.`,
		};
	}

	const maxSortRes = await db
		.prepare(
			`SELECT MAX(sort_order) as maxSort FROM devices WHERE ${ownership.clause}`,
		)
		.bind(...ownership.params)
		.first();
	const newSortOrder = (Number((maxSortRes as any)?.maxSort) || 0) + 1;

	await db
		.prepare(
			"INSERT INTO devices (github_id, username, device_info, raw_device_info, is_public, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.bind(
			user.github_id || null,
			resolvedUsername,
			JSON.stringify(sanitized),
			sanitizedRaw ? JSON.stringify(sanitizedRaw) : null,
			isPublic ? 1 : 0,
			newSortOrder,
		)
		.run();

	return { ok: true };
}
