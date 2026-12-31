import type { APIRoute } from "astro";
import { buildOwnershipFilter } from "../../../../utils/auth";
import { typedEnv as env } from "../../../../utils/env";

const wantsJson = (request: Request) =>
	(request.headers.get("Accept") || "").includes("application/json");

export const POST: APIRoute = async ({ request, params, locals, redirect }) => {
	const id = Number(params.id);
	const user = locals.user;
	if (!user) return new Response("Unauthorized", { status: 401 });
	if (!Number.isInteger(id) || id <= 0) {
		return new Response("Invalid device id", { status: 400 });
	}

	const ownership = buildOwnershipFilter(user);
	const formData = await request.formData();

	if (formData.has("note")) {
		const noteValue = formData.get("note");
		const trimmed = noteValue ? String(noteValue).trim().slice(0, 40) : "";
		const note = trimmed.length > 0 ? trimmed : null;
		await env.DB.prepare(
			`UPDATE devices SET note = ? WHERE id = ? AND ${ownership.clause}`,
		)
			.bind(note, id, ...ownership.params)
			.run();
	}

	if (formData.has("action")) {
		const action = formData.get("action");
		if (action === "up" || action === "down") {
			// Load user's devices in exact display order and swap adjacent entries cleanly
			const listRes = await env.DB.prepare(
				`SELECT id FROM devices WHERE ${ownership.clause} ORDER BY sort_order DESC, created_at DESC, id DESC`,
			)
				.bind(...ownership.params)
				.all();

			const ids = (listRes.results || []).map((r: any) => Number(r.id));
			const currentIndex = ids.indexOf(id);

			if (currentIndex !== -1) {
				const targetIndex =
					action === "up" ? currentIndex - 1 : currentIndex + 1;
				if (targetIndex >= 0 && targetIndex < ids.length) {
					[ids[currentIndex], ids[targetIndex]] = [
						ids[targetIndex],
						ids[currentIndex],
					];

					// Normalize sort_order descending (n .. 1) atomically so ties/gaps never recur
					const total = ids.length;
					const statements = ids.map((deviceId, idx) =>
						env.DB.prepare(
							`UPDATE devices SET sort_order = ? WHERE id = ? AND ${ownership.clause}`,
						).bind(total - idx, deviceId, ...ownership.params),
					);
					await env.DB.batch(statements);
				}
			}
		}
	}

	if (wantsJson(request)) {
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		});
	}

	return redirect(`/user/${encodeURIComponent(user.username)}`);
};
