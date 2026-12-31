#!/usr/bin/env node

// Backfill github_id for existing users in the remote D1 database
// Usage: CLOUDFLARE_ACCOUNT_ID=... node scripts/backfill-github-id.mjs

import { execFileSync } from "node:child_process";

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!ACCOUNT_ID) {
	console.error(
		"Error: CLOUDFLARE_ACCOUNT_ID environment variable is required.",
	);
	process.exit(1);
}

const VALID_GITHUB_USERNAME = /^[a-zA-Z0-9-]+$/;

function d1Execute(sql) {
	const result = execFileSync(
		"npx",
		["wrangler", "d1", "execute", "fetchbook-db", "--remote", "--command", sql],
		{
			cwd: process.cwd(),
			encoding: "utf-8",
			timeout: 30000,
			env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID },
		},
	);
	const jsonMatch = result.match(/\[[\s\S]*\]/);
	if (jsonMatch) {
		return JSON.parse(jsonMatch[0]);
	}
	return null;
}

async function getGitHubId(username) {
	const res = await fetch(
		`https://api.github.com/users/${encodeURIComponent(username)}`,
		{
			headers: {
				"User-Agent": "fetchbook-backfill",
				Accept: "application/vnd.github.v3+json",
			},
		},
	);
	if (!res.ok) {
		console.error(
			`GitHub API error for ${username}: ${res.status} ${res.statusText}`,
		);
		return null;
	}
	const data = await res.json();
	return typeof data.id === "number" ? data.id : null;
}

async function main() {
	const queryResult = d1Execute(
		"SELECT DISTINCT username FROM devices WHERE github_id IS NULL",
	);
	const usernames = queryResult?.[0]?.results?.map((r) => r.username) || [];

	console.log(`Found ${usernames.length} users to backfill:\n`);

	let success = 0;
	let failed = 0;

	for (const username of usernames) {
		if (typeof username !== "string" || !VALID_GITHUB_USERNAME.test(username)) {
			console.warn(`  Skipping invalid username: ${String(username)}`);
			failed++;
			continue;
		}

		process.stdout.write(`  ${username} → `);

		const githubId = await getGitHubId(username);
		if (!githubId || !Number.isInteger(githubId)) {
			failed++;
			continue;
		}

		process.stdout.write(`ID ${githubId} → `);

		try {
			d1Execute(
				`UPDATE devices SET github_id = ${githubId} WHERE username = '${username}' AND github_id IS NULL`,
			);
			console.log("✓ updated");
			success++;
		} catch {
			console.log("✗ DB update failed");
			failed++;
		}

		// Rate limiting: GitHub allows 60 req/hr for unauthenticated
		await new Promise((r) => setTimeout(r, 1000));
	}

	console.log(`\nDone: ${success} updated, ${failed} failed`);
}

main().catch(console.error);
