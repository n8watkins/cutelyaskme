// What visitors to the landing page say they want. Reads the date_wishes table
// and prints the tallies: npm run wishes

import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
if (!url) throw new Error("TURSO_DATABASE_URL is required");
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

const bar = (share) => "█".repeat(Math.round(share * 24)).padEnd(24, "·");
const percent = (share) => `${Math.round(share * 100)}%`.padStart(4);

function table(title, counts, total) {
  console.log(`\n${title}`);
  const rows = [...counts].sort((a, b) => b[1].share - a[1].share);
  if (rows.length === 0) console.log("  Nobody has answered this yet.");
  for (const [name, { share, detail }] of rows) console.log(`  ${name.padEnd(12)} ${bar(share)} ${percent(share)}  ${detail}`);
  if (total !== undefined) console.log(`  (${total} answered)`);
}

try {
  const { rows } = await client.execute("SELECT * FROM date_wishes ORDER BY updated_at DESC");
  console.log(`${rows.length} visitors told us something.`);

  const seen = new Map();
  for (const row of rows) {
    for (const id of JSON.parse(row.loved)) seen.set(id, { yes: (seen.get(id)?.yes ?? 0) + 1, no: seen.get(id)?.no ?? 0 });
    for (const id of JSON.parse(row.passed)) seen.set(id, { yes: seen.get(id)?.yes ?? 0, no: (seen.get(id)?.no ?? 0) + 1 });
  }
  // Share of the people who saw a card, so late cards aren't marked down.
  table(
    "Would love it (of those who swiped it)",
    [...seen].map(([id, { yes, no }]) => [id, { share: yes / (yes + no), detail: `${yes} of ${yes + no}` }]),
  );

  for (const [column, title] of [["best_part", "What made their best date good"], ["gift", "The keepsake they'd buy"]]) {
    const counts = new Map();
    for (const row of rows) if (row[column]) counts.set(row[column], (counts.get(row[column]) ?? 0) + 1);
    const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
    table(title, [...counts].map(([id, n]) => [id, { share: n / total, detail: String(n) }]), total);
  }

  const notes = rows.filter((row) => row.note);
  console.log(`\nMissing from the island (${notes.length})`);
  for (const row of notes.slice(0, 40)) console.log(`  ${String(row.updated_at).slice(0, 10)}  ${row.note}`);
} finally {
  client.close();
}
