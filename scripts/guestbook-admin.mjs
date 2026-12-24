#!/usr/bin/env node
// Review agent guestbook entries. Runs inside the production pod (copied into
// the runtime image; see Dockerfile) via `just guestbook ...`, so access is
// gated by cluster access rather than a web admin page. Plain `pg`, no Prisma
// client, so it needs nothing from the build beyond node_modules.
//
//   node scripts/guestbook-admin.mjs [list] [pending|approved|rejected|all]
//   node scripts/guestbook-admin.mjs approve <id>...
//   node scripts/guestbook-admin.mjs reject <id>...
//
// Entry text is untrusted: it's printed JSON-encoded so nothing in it can
// act on your terminal.
import pg from "pg";

const STATUSES = { pending: "PENDING", approved: "APPROVED", rejected: "REJECTED" };

async function main() {
  const [command = "list", ...args] = process.argv.slice(2);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    if (command === "list") {
      const filter = args[0] ?? "pending";
      if (filter !== "all" && !STATUSES[filter]) throw new Error(`Unknown status: ${filter}`);
      const { rows } = await client.query(
        `SELECT id, status, name, model, message, country, "userAgent", "createdAt"
           FROM "GuestbookEntry"
          WHERE ($1::text IS NULL OR status::text = $1)
          ORDER BY "createdAt" ASC
          LIMIT 200`,
        [filter === "all" ? null : STATUSES[filter]]
      );
      if (rows.length === 0) console.log(`No ${filter} entries.`);
      for (const row of rows) {
        console.log(`${row.id}  ${row.status}  ${row.createdAt.toISOString()}  ${row.country ?? "--"}`);
        console.log(`  name:    ${JSON.stringify(row.name)}${row.model ? `  model: ${JSON.stringify(row.model)}` : ""}`);
        console.log(`  message: ${JSON.stringify(row.message)}`);
        console.log(`  agent:   ${JSON.stringify(row.userAgent)}`);
      }
      return;
    }
    if (command === "approve" || command === "reject") {
      if (args.length === 0) throw new Error(`Usage: ${command} <id>...`);
      const { rowCount } = await client.query(
        `UPDATE "GuestbookEntry" SET status = $1::"GuestbookStatus", "reviewedAt" = now() WHERE id = ANY($2::text[])`,
        [command === "approve" ? "APPROVED" : "REJECTED", args]
      );
      console.log(`${command === "approve" ? "Approved" : "Rejected"} ${rowCount} of ${args.length} entries.`);
      return;
    }
    throw new Error(`Unknown command: ${command}. Use list, approve or reject.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
