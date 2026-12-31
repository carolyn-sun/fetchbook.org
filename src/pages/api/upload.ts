import type { APIRoute } from "astro";
import { verifyCliToken } from "../../utils/auth";
import {
	MAX_PAYLOAD_BYTES,
	parseAndSanitizePayload,
	saveUserDevice,
} from "../../utils/device-service";
import { typedEnv as env } from "../../utils/env";
import { stripBom } from "../../utils/fastfetch";

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});

export const POST: APIRoute = async ({ request }) => {
	const contentType = request.headers.get("Content-Type") || "";
	const authHeader = request.headers.get("Authorization");

	if (!authHeader || !authHeader.startsWith("Bearer ")) {
		return jsonResponse(
			{
				error:
					"Missing or invalid Authorization header. Please pass your CLI token as a Bearer token.",
			},
			401,
		);
	}

	const token = authHeader.slice("Bearer ".length).trim();
	const user = await verifyCliToken(token, env.JWT_SECRET);
	if (!user) {
		return jsonResponse(
			{
				error: "Invalid CLI token. Get a fresh one from the home page.",
			},
			401,
		);
	}

	const rawText = stripBom(await request.text());
	if (rawText.length > MAX_PAYLOAD_BYTES) {
		return jsonResponse({ error: "Payload too large. Max 100KB." }, 413);
	}

	let deviceInfoRaw: unknown;
	if (contentType.includes("application/json")) {
		try {
			deviceInfoRaw = JSON.parse(rawText);
		} catch {
			return jsonResponse({ error: "Invalid JSON format." }, 400);
		}
	} else {
		deviceInfoRaw = rawText;
	}

	const parsed = parseAndSanitizePayload(deviceInfoRaw);
	if (!parsed.ok) {
		return jsonResponse({ error: parsed.error }, 400);
	}

	const isPublic =
		parsed.data.isPublicOverride !== undefined
			? parsed.data.isPublicOverride
			: true;

	const saved = await saveUserDevice({
		db: env.DB,
		user,
		sanitized: parsed.data.sanitized,
		sanitizedRaw: parsed.data.sanitizedRaw,
		isPublic,
	});

	if (!saved.ok) {
		return jsonResponse({ error: saved.error }, saved.status);
	}

	return jsonResponse({
		success: true,
		sanitized_info: parsed.data.sanitized,
	});
};
