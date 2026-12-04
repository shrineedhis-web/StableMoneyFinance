// Optional: create tables up front (the app also creates them automatically on first request).
import postgres from "postgres";
import { readFileSync } from "node:fs";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL first");
const src = readFileSync(new URL("../lib/db.ts", import.meta.url), "utf8");
const schema = src.match(/export const SCHEMA = `([\s\S]*?)`;/)[1];
const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", max: 1 });
await sql.unsafe(schema);
console.log("✓ tables ready");
await sql.end();
