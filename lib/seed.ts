import { db } from "./db";
import { importRows, parseSheet } from "./importer";
import { runDataMigrations } from "./migrations";

/**
 * The team's month-end close checklist, loaded automatically the first time the app runs
 * (only once, and only if the tracker is empty). Edit data/november-2026-close-checklist.tsv
 * and paste it here, or set SEED_CHECKLIST=false to start empty.
 */
export const CHECKLIST_TSV = "#\tSection\tSchedule / Task\tOwner\tDue Date\tStatus\tPriority\tCompleted On\tDays Left\tFlag\tReviewer\tRemarks\n1\tBalance Sheet\tAP & AR schedule\tAdarsh\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n2\tBalance Sheet\tBank recon/BRS\tAdarsh\t03-Dec-26\tIn Progress\tHigh\t\t-1 d\tOverdue\t\tBank Statements received - Ujivan bank pending \n3\tBalance Sheet\tBank Balance Tracker(Final cash balance reporting)\tAdarsh\t03-Dec-26\tIn Progress\tHigh\t\t-1 d\tOverdue\t\t\n4\tBalance Sheet\tCredit Card\tAdarsh\t03-Dec-26\tNot Started\tMedium\t\t-1 d\tOverdue\t\t\n5\tBalance Sheet\tMutual funds \tAdarsh\t03-Dec-26\tNot Started\tMedium\t\t-1 d\tOverdue\t\t\n6\tBalance Sheet\tMMT Wallet\tAdarsh\t04-Dec-26\tNot Started\tMedium\t\tToday\tDue Soon\t\t\n7\tBalance Sheet\tFixed Deposit\tGokul\t05-Dec-26\tNot Started\tMedium\t\t1 d\tDue Soon\t\t\n8\tBalance Sheet\tFixed Assets\tAdarsh\t02-Dec-26\tNot Started\tMedium\t\t-2 d\tOverdue\t\t\n9\tBalance Sheet\tOther Balance sheet Schedule-\tAdarsh\t06-Dec-26\tNot Started\tMedium\t\t2 d\tDue Soon\t\t\n10\tBalance Sheet\tTDS Monthly payment and  workings\tSadaqath\t06-Dec-26\tNot Started\tHigh\t\t2 d\tDue Soon\t\t\n11\tBalance Sheet\tPrepaid Expenses\tAdarsh\t06-Dec-26\tNot Started\tMedium\t\t2 d\tDue Soon\t\t\n12\tBalance Sheet\tProvision Schedule YTD\tGokul\t11-Dec-26\tNot Started\tMedium\t\t7 d\tOn Track\t\t\n13\tBalance Sheet\tGSTR-1\tSadaqath\t06-Dec-26\tNot Started\tHigh\t\t2 d\tDue Soon\t\t\n14\tBalance Sheet\tGSTR-3B\tSadaqath\t20-Dec-26\tNot Started\tHigh\t\t16 d\tOn Track\t\t\n15\tBalance Sheet\tBonds Closure\tAvinash/gokul/Shrineedhi\t06-Dec-26\tNot Started\tMedium\t\t2 d\tDue Soon\t\t\n16\tBalance Sheet\tExpenses Review\tGokul\t16-Dec-26\tNot Started\tMedium\t\t12 d\tOn Track\t\t\n17\tBalance Sheet\tMIS Closure\tGokul\t16-Dec-26\tNot Started\tMedium\t\t12 d\tOn Track\t\t\n18\tP&L\tAdvertisement Exp\tAdarsh\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n19\tP&L\tConsultant Expenses\tAdarsh\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n20\tP&L\tLegal and Professional\tAdarsh\t12-Dec-26\tNot Started\tMedium\t16-Oct-26\t8 d\tOn Track\t\t\n21\tP&L\tOD Interest Calculation\tGokul\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n22\tP&L\tSoftware Expenses\tAdarsh\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n23\tP&L\tOther P&L Shedules\tAdarsh\t12-Dec-26\tNot Started\tMedium\t\t8 d\tOn Track\t\t\n24\tP&L\tTravel and Accommodation\tAdarsh\t12-Dec-26\tNot Started\tMedium\t16-Oct-26\t8 d\tOn Track\t\t\n25\tOther\tMSME Details 4 entity\tShrineedhi \t03-Dec-26\tNot Started\tHigh\t16-Oct-26\t-1 d\tOverdue\t\t\n26\tOther\t360 ONE HDFC Demat/loan account supporting doc \tShrineedhi \t\tNot Started\tMedium\t16-Oct-26\t\t\t\t\n";

let seeding: Promise<void> | null = null;

export function seedOnce() {
  if (process.env.SEED_CHECKLIST === "false") return runDataMigrations();
  if (!seeding) seeding = run().then(() => runDataMigrations()).catch((e) => {
    console.error("seed failed", e);
    seeding = null;
  });
  return seeding;
}

async function run() {
  const sql = await db();
  await sql`CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)`;
  // claim the seed slot atomically so two cold starts can't both load it
  const claimed = await sql`INSERT INTO app_meta (key, value) VALUES ('seeded', now()::text) ON CONFLICT (key) DO NOTHING RETURNING key`;
  if (!claimed.length) return;
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM tasks`;
  if (n > 0) return; // team already has tasks, never overwrite
  const { rows } = parseSheet(CHECKLIST_TSV);
  await importRows(rows, { name: "Checklist setup" }, { announce: false, period: "2026-11" });
}
