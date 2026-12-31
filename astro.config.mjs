import cloudflare from "@astrojs/cloudflare";
import { defineConfig } from "astro/config";

export default defineConfig({
	output: "server",
	security: {
		checkOrigin: true,
	},
	server: {
		host: "127.0.0.1",
		port: 8787,
	},
	adapter: cloudflare({
		platformProxy: {
			enabled: true,
		},
	}),
});
