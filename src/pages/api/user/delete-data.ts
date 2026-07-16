import type { APIRoute } from "astro";
import { typedEnv as env } from "../../../utils/env";

export const POST: APIRoute = async ({ locals, redirect }) => {
	const user = locals.user;
	if (!user) {
		return new Response("Unauthorized", { status: 401 });
	}
	await env.DB.prepare(
		user.github_id
			? "DELETE FROM devices WHERE github_id = ?"
			: "DELETE FROM devices WHERE username = ?",
	)
		.bind(user.github_id || user.username)
		.run();
	return redirect("/privacy");
};
