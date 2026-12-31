import { describe, expect, it } from "vitest";
import {
	buildOwnershipFilter,
	sanitizeReturnTo,
	signCliToken,
	signSessionToken,
	verifyCliToken,
	verifySessionToken,
} from "./auth";

const TEST_SECRET = "test-secret-key-for-unit-tests";

describe("auth utilities", () => {
	it("isolates CLI tokens from session tokens", async () => {
		const user = { username: "alice", github_id: 42 };
		const sessionToken = await signSessionToken(user, TEST_SECRET);
		const cliToken = await signCliToken(user, TEST_SECRET);

		expect(await verifySessionToken(sessionToken, TEST_SECRET)).toEqual(user);
		expect(await verifyCliToken(cliToken, TEST_SECRET)).toEqual(user);

		// CLI token MUST NOT be accepted as a web session cookie
		expect(await verifySessionToken(cliToken, TEST_SECRET)).toBeNull();
		// Session cookie MUST NOT be accepted as a CLI bearer token
		expect(await verifyCliToken(sessionToken, TEST_SECRET)).toBeNull();
	});

	it("builds unified ownership filter covering github_id and legacy NULL rows", () => {
		expect(buildOwnershipFilter({ username: "alice", github_id: 42 })).toEqual({
			clause: "(github_id = ? OR (github_id IS NULL AND username = ?))",
			params: [42, "alice"],
		});
		expect(buildOwnershipFilter({ username: "alice", github_id: 0 })).toEqual({
			clause: "username = ?",
			params: ["alice"],
		});
	});

	it("sanitizes returnTo paths against open redirects", () => {
		expect(sanitizeReturnTo("/privacy")).toBe("/privacy");
		expect(sanitizeReturnTo("/user/alice")).toBe("/user/alice");
		expect(sanitizeReturnTo("https://evil.com")).toBe("/");
		expect(sanitizeReturnTo("//evil.com")).toBe("/");
		expect(sanitizeReturnTo("/\\evil.com")).toBe("/");
		expect(sanitizeReturnTo(null)).toBe("/");
	});
});
