import type { APIRoute } from "astro";
import { buildOwnershipFilter } from "../../../utils/auth";
import { typedEnv as env } from "../../../utils/env";

export const POST: APIRoute = async ({ locals, redirect }) => {
	const user = locals.user;
	if (!user) {
		return new Response("Unauthorized", { status: 401 });
	}
	const ownership = buildOwnershipFilter(user);
	await env.DB.prepare(`DELETE FROM devices WHERE ${ownership.clause}`)
		.bind(...ownership.params)
		.run();
	return redirect("/privacy");
};
