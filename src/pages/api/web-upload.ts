import type { APIRoute } from "astro";
import {
	MAX_PAYLOAD_BYTES,
	parseAndSanitizePayload,
	saveUserDevice,
} from "../../utils/device-service";
import { typedEnv as env } from "../../utils/env";

const wantsJson = (request: Request) =>
	(request.headers.get("Accept") || "").includes("application/json");

const respondError = (request: Request, message: string, status: number) => {
	if (wantsJson(request)) {
		return new Response(JSON.stringify({ error: message }), {
			status,
			headers: { "Content-Type": "application/json" },
		});
	}
	return new Response(message, { status });
};

export const POST: APIRoute = async ({ request, locals, redirect }) => {
	const user = locals.user;
	if (!user || !user.username) {
		return respondError(request, "Unauthorized: Please login.", 401);
	}

	const formData = await request.formData();
	const isPublic = formData.get("is_public") === "1";
	const deviceInfoStrRaw = formData.get("device_info");
	if (typeof deviceInfoStrRaw !== "string") {
		return respondError(
			request,
			"Invalid form submission: missing or invalid 'device_info' field.",
			400,
		);
	}

	if (deviceInfoStrRaw.length > MAX_PAYLOAD_BYTES) {
		return respondError(
			request,
			"Payload too large: 'device_info' exceeds 100KB.",
			413,
		);
	}

	const parsed = parseAndSanitizePayload(deviceInfoStrRaw);
	if (!parsed.ok) {
		return respondError(request, parsed.error, 400);
	}

	const saved = await saveUserDevice({
		db: env.DB,
		user,
		sanitized: parsed.data.sanitized,
		sanitizedRaw: parsed.data.sanitizedRaw,
		isPublic,
	});

	if (!saved.ok) {
		return respondError(request, saved.error, saved.status);
	}

	const targetUrl = `/user/${encodeURIComponent(user.username)}`;
	if (wantsJson(request)) {
		return new Response(
			JSON.stringify({ success: true, redirect: targetUrl }),
			{
				status: 200,
				headers: { "Content-Type": "application/json" },
			},
		);
	}

	return redirect(targetUrl);
};
