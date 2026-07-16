import type { APIRoute } from "astro";
import { typedEnv as env } from "../../../../utils/env";

export const POST: APIRoute = async ({ request, params, locals, redirect }) => {
	const id = params.id;
	const user = locals.user;
	if (!user) return new Response("Unauthorized", { status: 401 });

	const formData = await request.formData();
	const isPublic = formData.get("is_public") === "1" ? 1 : 0;

	await env.DB.prepare(
		user.github_id
			? "UPDATE devices SET is_public = ? WHERE id = ? AND github_id = ?"
			: "UPDATE devices SET is_public = ? WHERE id = ? AND username = ?",
	)
		.bind(isPublic, id, user.github_id || user.username)
		.run();

	return redirect(`/user/${user.username}`);
};
