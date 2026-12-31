import { defineMiddleware } from "astro:middleware";
import { verifySessionToken } from "./utils/auth";
import { typedEnv as env } from "./utils/env";

export const onRequest = defineMiddleware(async (context, next) => {
	const token = context.cookies.get("auth_token")?.value;
	const JWT_SECRET = env.JWT_SECRET;

	if (token && JWT_SECRET) {
		const user = await verifySessionToken(token, JWT_SECRET);
		if (user) {
			context.locals.user = user;
		} else {
			context.locals.user = null;
			context.cookies.delete("auth_token", { path: "/" });
		}
	} else {
		context.locals.user = null;
	}

	return next();
});
