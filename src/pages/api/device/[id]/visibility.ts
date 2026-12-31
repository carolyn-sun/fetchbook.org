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

	const formData = await request.formData();
	const isPublic = formData.get("is_public") === "1" ? 1 : 0;

	const ownership = buildOwnershipFilter(user);
	await env.DB.prepare(
		`UPDATE devices SET is_public = ? WHERE id = ? AND ${ownership.clause}`,
	)
		.bind(isPublic, id, ...ownership.params)
		.run();

	if (wantsJson(request)) {
		return new Response(
			JSON.stringify({ success: true, is_public: isPublic === 1 }),
			{
				headers: { "Content-Type": "application/json" },
			},
		);
	}

	return redirect(`/user/${encodeURIComponent(user.username)}`);
};
