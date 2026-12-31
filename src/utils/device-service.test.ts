import { describe, expect, it } from "vitest";
import { parseAndSanitizePayload } from "./device-service";

describe("device-service payload parsing & sanitization", () => {
	it("sanitizes raw payload BEFORE normalization so serial numbers cannot leak into formatted values", () => {
		const rawPayload = [
			{ type: "Title", result: { userName: "alice", hostName: "workstation" } },
			{ type: "OS", result: { prettyName: "Ubuntu 24.04", id: "ubuntu" } },
			{
				type: "Board",
				result: {
					name: "B650E",
					serial: "SECRET-BOARD-SERIAL-999",
					uuid: "11111111-2222-3333-4444-555555555555",
				},
			},
			{
				type: "Wifi",
				result: [{ ssid: "MyHomeWifi", bssid: "aa:bb:cc:dd:ee:ff" }],
			},
			{
				type: "PublicIp",
				result: { ip: "203.0.113.5", location: "Tokyo, JP" },
			},
		];

		const res = parseAndSanitizePayload(rawPayload);
		expect(res.ok).toBe(true);
		if (!res.ok) return;

		// Serial and UUID must not appear in Board formatted output or raw JSON
		expect(res.data.sanitized.Board).toBe("B650E");
		expect(JSON.stringify(res.data.sanitized)).not.toContain(
			"SECRET-BOARD-SERIAL-999",
		);
		expect(JSON.stringify(res.data.sanitizedRaw)).not.toContain(
			"SECRET-BOARD-SERIAL-999",
		);
		expect(JSON.stringify(res.data.sanitizedRaw)).not.toContain("MyHomeWifi");
		expect(JSON.stringify(res.data.sanitizedRaw)).not.toContain("Tokyo, JP");
		expect(res.data.sanitized.Wifi).toBeUndefined();
		expect(res.data.sanitized.PublicIp).toBeUndefined();
	});

	it("handles UTF-8 BOM prefixed JSON strings from Windows", () => {
		const bomJson = `\uFEFF${JSON.stringify([
			{ type: "OS", result: { prettyName: "Windows 11", id: "windows" } },
		])}`;
		const res = parseAndSanitizePayload(bomJson);
		expect(res.ok).toBe(true);
		if (res.ok) {
			expect(res.data.sanitized.OS).toBe("Windows 11");
		}
	});
});
