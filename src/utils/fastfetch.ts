// Modules whose entire payload should be stripped before storage/display
const SENSITIVE_MODULE_TYPES = new Set<string>([
	"localip",
	"publicip",
	"wifi",
	"dns",
	"bluetooth",
	"bluetoothradio",
]);

// Case-insensitive set of keys whose values should not be uploaded verbatim.
const SENSITIVE_KEYS = new Set<string>([
	"localip",
	"local ip",
	"publicip",
	"public ip",
	"ip",
	"ip address",
	"mac",
	"mac address",
	"bssid",
	"ssid",
	"serial",
	"serialnumber",
	"serial number",
	"uuid",
	"machineid",
	"machine id",
	"boardserial",
	"chassisserial",
	"biosserial",
]);

const ipv4Regex = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
// Strict IPv6 matcher (full 8-group or ::-compressed) that avoids false positives on HH:MM:SS timestamps or C++ ::
const ipv6Regex =
	/(?<![A-Za-z0-9_])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,5})?|:(?::[0-9A-Fa-f]{1,4}){1,7})(?![A-Za-z0-9_:])/g;
const macRegex = /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g;

export const stripBom = (text: string): string => text.replace(/^\uFEFF/, "");

// Helper to sanitize MAC/IP, hardware identifiers, and sensitive fastfetch modules
export const sanitizeDeviceInfo = (info: any): any => {
	const redactString = (value: string): string => {
		let redacted = value;
		redacted = redacted.replace(ipv4Regex, "[REDACTED_IP]");
		redacted = redacted.replace(macRegex, "[REDACTED_MAC]"); // MAC must run before IPv6
		redacted = redacted.replace(ipv6Regex, "[REDACTED_IP]");
		return redacted;
	};

	const sanitize = (value: any, parentKey?: string): any => {
		if (value === null || value === undefined) {
			return value;
		}

		// If this value is under a sensitive key, drop it entirely.
		if (parentKey) {
			const keyLower = parentKey.toLowerCase();
			if (SENSITIVE_KEYS.has(keyLower)) {
				return undefined;
			}
		}

		const t = typeof value;
		if (t === "string") {
			return redactString(value);
		}
		if (t !== "object") {
			return value;
		}

		if (Array.isArray(value)) {
			return value
				.filter((item) => {
					// Drop entire fastfetch module objects for sensitive module types
					if (
						item &&
						typeof item === "object" &&
						typeof item.type === "string" &&
						SENSITIVE_MODULE_TYPES.has(item.type.toLowerCase())
					) {
						return false;
					}
					return true;
				})
				.map((item) => sanitize(item))
				.filter((item) => item !== undefined);
		}

		const result: any = Object.create(null);
		for (const key of Object.keys(value)) {
			const sanitized = sanitize(value[key], key);
			if (sanitized !== undefined) {
				result[key] = sanitized;
			}
		}
		return result;
	};

	return sanitize(info);
};

export const parseTextInfo = (text: string) => {
	const lines = stripBom(text).split("\n");
	const result: Record<string, string> = Object.create(null);
	for (const line of lines) {
		if (line.trim() === "") continue;
		// Match Key: Value separated by a large space from logo
		let m = line.match(/(?:^|\s{2,})([A-Za-z\-_][A-Za-z0-9 \-_]*?):\s+(.*)$/);
		if (m) {
			result[m[1].trim()] = m[2].trim();
			continue;
		}
		// Match user@host
		m = line.match(/(?:^|\s{2,})([a-zA-Z0-9_\-.]+@[a-zA-Z0-9_\-.]+)$/);
		if (m) {
			result["User@Host"] = m[1].trim();
		}
	}
	return result;
};

const KEY_MAP: Record<string, string> = {
	os: "OS",
	host: "Host",
	kernel: "Kernel",
	uptime: "Uptime",
	packages: "Packages",
	shell: "Shell",
	resolution: "Resolution",
	de: "DE",
	wm: "WM",
	wmtheme: "WM Theme",
	theme: "Theme",
	icons: "Icons",
	font: "Font",
	cursor: "Cursor",
	terminal: "Terminal",
	terminalfont: "Terminal Font",
	cpu: "CPU",
	gpu: "GPU",
	memory: "Memory",
	swap: "Swap",
	disk: "Disk",
	localip: "Local IP",
	battery: "Battery",
	poweradapter: "Power Adapter",
	locale: "Locale",
};

export const toGB = (b?: number) => {
	if (typeof b !== "number" || !Number.isFinite(b)) return "";
	if (b <= 0) return "0.00 GiB";
	return `${(b / 1024 / 1024 / 1024).toFixed(2)} GiB`;
};

export const formatFastfetchResult = (
	type: string,
	result: any,
): string | { keySuffix?: string; value: string }[] => {
	if (typeof result === "string") return result;
	if (result?.error) return String(result.error);
	if (!result || typeof result !== "object") return String(result);

	const t = type.toLowerCase();
	if (t === "title" || t === "user@host") {
		return `${result.userName || result.user || "user"}@${result.hostName || result.host || "host"}`;
	}
	if (t === "os")
		return `${result.prettyName || result.name || ""} ${result.arch || ""}`.trim();
	if (t === "host")
		return `${result.name || result.family || ""} ${result.version || ""}`.trim();
	if (t === "kernel")
		return `${result.name || ""} ${result.release || result.version || ""}`.trim();
	if (t === "uptime") {
		let s = Math.max(0, (result.uptime || 0) / 1000);
		const days = Math.floor(s / 86400);
		s %= 86400;
		const hours = Math.floor(s / 3600);
		s %= 3600;
		const mins = Math.floor(s / 60);
		if (days === 0 && hours === 0 && mins === 0) return "< 1 min";
		const pd = days > 0 ? `${days} days, ` : "";
		const ph = hours > 0 ? `${hours} hours, ` : "";
		const pm = mins > 0 ? `${mins} mins` : "";
		return `${pd}${ph}${pm}`.replace(/,\s*$/, "");
	}
	if (t === "packages")
		return Object.entries(result)
			.filter(([_k, v]) => typeof v === "number" && v > 0)
			.map(([k, v]) => `${v} (${k})`)
			.join(", ");
	if (t === "shell")
		return `${result.prettyName || result.name || ""} ${result.version || ""}`.trim();
	if (t === "resolution" || t === "display") {
		if (!Array.isArray(result)) result = [result];
		return result.map((d: any, index: number) => {
			const suffix = d.name
				? ` (${d.name})`
				: result.length > 1
					? ` (${index + 1})`
					: "";
			const res = `${d.output?.width || d.width || 0}x${d.output?.height || d.height || 0}`;
			const rate = d.output?.refreshRate || d.refreshRate || 0;
			const rateStr = rate > 0 ? ` @ ${rate} Hz` : "";
			const typ = d.type ? ` [${d.type}]` : "";
			return { keySuffix: suffix, value: `${res}${rateStr}${typ}` };
		});
	}
	if (t === "de")
		return `${result.prettyName || result.name || ""} ${result.version || ""}`.trim();
	if (t === "wm")
		return `${result.prettyName || result.name || ""} ${result.version || ""}`.trim();
	if (t === "terminal")
		return `${result.prettyName || result.name || ""} ${result.version || ""}`.trim();
	if (t === "cpu") {
		const freq = result.frequency?.max || result.freq?.max || 0;
		const freqStr = freq > 0 ? `@ ${(freq / 1000).toFixed(2)} GHz` : "";
		return `${result.name || result.cpu || ""} (${result.cores?.logical || result.cores?.physical || "?"}) ${freqStr}`.trim();
	}
	if (t === "gpu") {
		if (!Array.isArray(result)) result = [result];
		return result
			.filter((g: any) => Boolean(g && (g.name || g.gpu)))
			.map((g: any, index: number, arr: any[]) => {
				const freq = g.frequency || 0;
				const freqStr = freq > 0 ? `@ ${(freq / 1000).toFixed(2)} GHz ` : "";
				const cores = g.coreCount ? `(${g.coreCount}) ` : "";
				const typ = g.type && g.type !== "Unknown" ? `[${g.type}]` : "";
				const suffix = arr.length > 1 ? ` (${index + 1})` : "";
				return {
					keySuffix: suffix,
					value: `${g.name || g.gpu || ""} ${cores}${freqStr}${typ}`.trim(),
				};
			});
	}
	if (t === "memory") {
		if (!result.total) return "";
		const perc = Math.round((result.used / result.total) * 100) || 0;
		return `${toGB(result.used)} / ${toGB(result.total)} (${perc}%)`;
	}
	if (t === "swap") {
		if (Array.isArray(result)) {
			const used = result.reduce(
				(acc: number, curr: any) => acc + (curr.used || 0),
				0,
			);
			const total = result.reduce(
				(acc: number, curr: any) => acc + (curr.total || 0),
				0,
			);
			if (total === 0) return "Disabled";
			const perc = Math.round((used / total) * 100) || 0;
			return `${toGB(used)} / ${toGB(total)} (${perc}%)`;
		}
	}
	if (t === "disk") {
		if (!Array.isArray(result)) result = [result];
		return result
			.map((d: any) => {
				const mp = d.mountpoint || d.name || "/";
				// On Unix/macOS, only show the root disk `/` to avoid partition clutter
				// Windows drives (e.g., `C:\`) don't start with `/` and will pass through
				if (mp.startsWith("/") && mp !== "/") return null;
				const suffix = ` (${mp})`;
				const bytes = d.bytes || d;
				let perc = 0;
				if (bytes.total)
					perc = Math.round((bytes.used / bytes.total) * 100) || 0;
				const fsStr = d.filesystem ? ` - ${d.filesystem}` : "";
				const ro = d.volumeType?.includes("Read-only") ? " [Read-only]" : "";
				return {
					keySuffix: suffix,
					value: `${toGB(bytes.used)} / ${toGB(bytes.total)} (${perc}%)${fsStr}${ro}`,
				};
			})
			.filter(Boolean);
	}
	if (t === "battery") {
		const formatOne = (b: any) => {
			if (b?.capacity === undefined || b?.capacity === null) return "";
			const status = b.status ? ` [${b.status}]` : "";
			return `${b.capacity}%${status}`;
		};
		if (Array.isArray(result))
			return result.map(formatOne).filter(Boolean).join(", ");
		return formatOne(result);
	}
	if (t === "poweradapter") {
		if (!Array.isArray(result)) result = [result];
		return result
			.map((p: any) => {
				const w = p.watts ? `${p.watts}W` : "";
				const name = p.name && p.name !== "0" ? ` (${p.name})` : "";
				return `${w}${name}`.trim();
			})
			.filter(Boolean)
			.join(", ");
	}
	if (t === "localip") {
		if (Array.isArray(result))
			return result
				.map((ip: any) => ip.localIpv4 || ip.ipv4 || "")
				.filter(Boolean)
				.join(", ");
	}

	if (t === "theme" || t === "wmtheme" || t === "icons") {
		if (typeof result === "string") return result;
		if (result.prettyName) return result.prettyName;
		if (result.name) return result.name;
		return Object.values(result)
			.filter((v) => typeof v === "string" && v)
			.join(", ");
	}
	if (t === "font") {
		if (result.display) return result.display;
		if (result.fonts && Array.isArray(result.fonts))
			return result.fonts
				.map((f: any) => (typeof f === "string" ? f : `${f.name} [${f.type}]`))
				.join(", ");
	}
	if (t === "terminalfont") {
		if (result.display) return result.display;
		if (result.font?.pretty) return result.font.pretty;
		if (result.font?.name)
			return `${result.font.name} ${result.font.size ? `(${result.font.size}pt)` : ""}`.trim();
	}
	if (t === "cursor") {
		if (result.theme)
			return `${result.theme} ${result.size ? `(${result.size}px)` : ""}`.trim();
	}

	// Generic fallback
	const values = [];
	if (Array.isArray(result)) return result.length === 0 ? "" : "[Array]";
	for (const k of Object.keys(result)) {
		if (
			(typeof result[k] === "string" && result[k]) ||
			typeof result[k] === "number"
		)
			values.push(result[k]);
	}
	return values.join(" ");
};

export const normalizeJSON = (parsed: any): Record<string, string> => {
	if (Array.isArray(parsed)) {
		const result: Record<string, string> = Object.create(null);
		for (const item of parsed) {
			if (!item || typeof item !== "object" || !item.type) continue;
			if (item.error) continue; // Fastfetch natively skips printing modules that threw errors
			const lowerType = String(item.type).toLowerCase();
			if (SENSITIVE_MODULE_TYPES.has(lowerType)) continue;

			// Handle User@Host extraction specifically if title module
			if (lowerType === "title" && item.result) {
				result["User@Host"] = formatFastfetchResult(
					lowerType,
					item.result,
				) as string;
				continue;
			}
			const key =
				KEY_MAP[lowerType] ||
				item.type.charAt(0).toUpperCase() + item.type.slice(1);
			if (item.text) {
				result[key] = String(item.text);
			} else if ("result" in item) {
				const formatted = formatFastfetchResult(lowerType, item.result);
				if (Array.isArray(formatted)) {
					formatted.forEach((f) => {
						if (f.value !== "") {
							result[key + (f.keySuffix || "")] = f.value;
						}
					});
				} else if (formatted !== "") {
					result[key] = formatted as string;
					if (lowerType === "os" && item.result && item.result.id) {
						result.OS_ID = item.result.id;
						if (item.result.idLike) {
							result.OS_ID_LIKE = item.result.idLike;
						}
					}
				}
			} else {
				result[key] = JSON.stringify(item);
			}
		}
		return result;
	} else if (typeof parsed === "object" && parsed !== null) {
		return parsed;
	}
	return {};
};

/**
 * Safely parses stored device row into a normalized key/value dictionary
 * without throwing on malformed JSON.
 */
export const safeParseDeviceInfo = (row: {
	raw_device_info?: string | null;
	device_info?: string | null;
}): Record<string, any> => {
	if (row.raw_device_info) {
		try {
			const parsed = JSON.parse(row.raw_device_info);
			return sanitizeDeviceInfo(normalizeJSON(sanitizeDeviceInfo(parsed)));
		} catch {
			// Fall back to pre-normalized device_info
		}
	}
	if (row.device_info) {
		try {
			const parsed = JSON.parse(row.device_info);
			if (parsed && typeof parsed === "object") {
				return parsed;
			}
		} catch {
			// Return empty object if corrupted
		}
	}
	return {};
};
