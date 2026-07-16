import type { APIRoute } from "astro";
import { typedEnv as env } from "../../../../utils/env";

export const POST: APIRoute = async ({ params, locals, redirect }) => {
	const id = params.id;
	const user = locals.user;
	if (!user) return new Response("Unauthorized", { status: 401 });

	await env.DB.prepare(
		user.github_id
			? "DELETE FROM devices WHERE id = ? AND github_id = ?"
			: "DELETE FROM devices WHERE id = ? AND username = ?",
	)
		.bind(id, user.github_id || user.username)
		.run();

	return redirect(`/user/${user.username}`);
};
