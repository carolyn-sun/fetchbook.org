#!/usr/bin/env node

// Backfill github_id for existing users in the remote D1 database
// Usage: node scripts/backfill-github-id.mjs

import { execSync } from "child_process";

const ACCOUNT_ID = "1805cb9294c475500bf37b8428d32fc5";

function d1Execute(sql) {
  const result = execSync(
    `CLOUDFLARE_ACCOUNT_ID=${ACCOUNT_ID} npx wrangler d1 execute fetchbook-db --remote --command="${sql.replace(/"/g, '\\"')}"`,
    { cwd: process.cwd(), encoding: "utf-8", timeout: 30000 }
  );
  const jsonMatch = result.match(/\[[\s\S]*\]/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]);
  }
  return null;
}

async function getGitHubId(username) {
  const res = await fetch(`https://api.github.com/users/${username}`, {
    headers: {
      "User-Agent": "fetchbook-backfill",
      Accept: "application/vnd.github.v3+json",
    },
  });
  if (!res.ok) {
    console.error(`GitHub API error for ${username}: ${res.status} ${res.statusText}`);
    return null;
  }
  const data = await res.json();
  return data.id;
}

async function main() {
  // Get all usernames with null github_id
  const queryResult = d1Execute("SELECT DISTINCT username FROM devices WHERE github_id IS NULL");
  const usernames = queryResult?.[0]?.results?.map((r) => r.username) || [];

  console.log(`Found ${usernames.length} users to backfill:\n`);

  let success = 0;
  let failed = 0;

  for (const username of usernames) {
    process.stdout.write(`  ${username} → `);

    const githubId = await getGitHubId(username);
    if (!githubId) {
      failed++;
      continue;
    }

    process.stdout.write(`ID ${githubId} → `);

    try {
      d1Execute(`UPDATE devices SET github_id = ${githubId} WHERE username = '${username}' AND github_id IS NULL`);
      console.log("✓ updated");
      success++;
    } catch (e) {
      console.log("✗ DB update failed");
      failed++;
    }

    // Rate limiting: GitHub allows 60 req/hr for unauthenticated
    await new Promise((r) => setTimeout(r, 1000));
  }

  console.log(`\nDone: ${success} updated, ${failed} failed`);
}

main().catch(console.error);
