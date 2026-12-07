import { db } from "./db";
import { currentPeriod, dueFor } from "./periods";
import { createTask } from "./tasks";

/**
 * One-time data changes, applied once per database and recorded in app_meta.
 * Add new entries at the end; never edit or reorder ones that may already have run.
 */

type AccountType = "Bank Account" | "Wallet" | "Credit card";
const ACCOUNTS: [entity: string, type: AccountType, name: string][] = [
  // ---- Alpha
  ["Alpha", "Bank Account", "ICICI Bank LTD - 344205000207"],
  ["Alpha", "Bank Account", "ICICI Bank LTD - 344205000205"],
  ["Alpha", "Bank Account", "ICICI Bank Ltd - 344205000484"],
  ["Alpha", "Bank Account", "RBL Bank LTD - 408447210699"],
  ["Alpha", "Bank Account", "UJJIVAN SMALL FINANCE BANK - 1111120250000298"],
  ["Alpha", "Bank Account", "Utkarsh Small Finance Bank - 1595020000000343"],
  ["Alpha", "Bank Account", "Kotak Bank LTD - 0249901311"],
  ["Alpha", "Bank Account", "Shivalik Bank - 102712250250"],
  ["Alpha", "Wallet", "Checking A/c"],
  ["Alpha", "Wallet", "Flexible benefit wallet"],
  ["Alpha", "Wallet", "Google Wallet"],
  ["Alpha", "Wallet", "Razorpay Salary Wallet - 984596487404446"],
  ["Alpha", "Wallet", "Petty Cash"],
  ["Alpha", "Wallet", "Undeposited Funds"],
  ["Alpha", "Credit card", "Stable Alpha ICICI Credit Card - 6000"],
  ["Alpha", "Credit card", "Saurabh ICICI Credit Card - 7008"],
  ["Alpha", "Credit card", "Harish ICICI Credit Card - 8006"],
  // ---- Finserv
  ["Finserv", "Bank Account", "Kotak Bank LTD - 5148422486"],
  ["Finserv", "Bank Account", "Kotak Bank LTD - 5148422479"],
  ["Finserv", "Bank Account", "Kotak Bank LTD - 5148972967"],
  ["Finserv", "Bank Account", "ICICI Bank LTD - 344205000276"],
  ["Finserv", "Bank Account", "ICICI Bank LTD - 344205000277"],
  ["Finserv", "Wallet", "Flexible Benefit Wallet"],
  ["Finserv", "Wallet", "CashFree Wallet"],
  ["Finserv", "Wallet", "Petty Cash"],
  ["Finserv", "Wallet", "Razorpay Salary Wallet - 984557929542850"],
  ["Finserv", "Wallet", "Razorpay Wallet - PG"],
  ["Finserv", "Wallet", "RazorPay X Payout - 4564561514881768"],
  ["Finserv", "Wallet", "Undeposited Funds"],
  // ---- Broking
  ["Broking", "Bank Account", "HDFC BANK LTD BSE EXCHANGE DUES A/C - 57500001345131"],
  ["Broking", "Bank Account", "HDFC Bank LTD - 57500001341129"],
  ["Broking", "Bank Account", "HDFC BANK LTD NSE EXCHANGE DUES AC - 57500001431538"],
  ["Broking", "Bank Account", "HDFC Bank LTD - 50200118258438"],
  ["Broking", "Bank Account", "ICICI Bank LTD - 344205000217"],
  ["Broking", "Bank Account", "Shivalik Small Finance Bank - 102712250252"],
  ["Broking", "Bank Account", "ICICI Bank LTD - 344205000218"],
  ["Broking", "Bank Account", "ICICI Bank LTD - LAS - 344205000577"],
  ["Broking", "Bank Account", "ICICI Bank LTD - 344205000601"],
  ["Broking", "Bank Account", "Kotak Bank LTD - 2052760468"],
  ["Broking", "Bank Account", "Ujjivan SMALL FINANCE BANK - 1111230320000001"],
  ["Broking", "Wallet", "Cashfree Wallet Prepaid"],
  ["Broking", "Wallet", "Cashfree Wallet Postpaid"],
  ["Broking", "Wallet", "Razorpay Salary Wallet - 984520008460291"],
  ["Broking", "Wallet", "Petty Cash"],
  ["Broking", "Wallet", "Undeposited Funds"],
];

// Same due days as the existing checklist: Bank recon/BRS and Credit Card on the 3rd, wallets on the 4th.
const PREFIX: Record<AccountType, { title: string; dueDay: number }> = {
  "Bank Account": { title: "Bank recon", dueDay: 3 },
  "Credit card": { title: "Credit card recon", dueDay: 3 },
  Wallet: { title: "Wallet recon", dueDay: 4 },
};

const MIGRATIONS: { key: string; run: () => Promise<string> }[] = [
  {
    key: "2026-12-07-account-recons-adarsh",
    run: async () => {
      const sql = await db();
      const period = await currentPeriod();
      let added = 0;
      for (const [entity, type, name] of ACCOUNTS) {
        const p = PREFIX[type];
        const title = `${p.title}: ${name}`;
        const [exists] = await sql`SELECT id FROM tasks WHERE period = ${period} AND entity = ${entity} AND lower(title) = lower(${title})`;
        if (exists) continue;
        await createTask(
          {
            title,
            entity,
            category: "Balance Sheet",
            owner_id: null,
            owner_name: "Adarsh",
            priority: "medium",
            due_date: dueFor(period, p.dueDay),
            recurring: true,
            period,
          },
          { name: "Checklist setup" },
          "import",
          { notify: false }
        );
        added++;
      }
      return `added ${added} account recon tasks to ${period}`;
    },
  },
];

let running: Promise<void> | null = null;
export function runDataMigrations() {
  if (!running) {
    running = (async () => {
      const sql = await db();
      await sql`CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)`;
      for (const m of MIGRATIONS) {
        const key = `migration:${m.key}`;
        // claim first so two servers starting together can't both run it
        const claimed = await sql`INSERT INTO app_meta (key, value) VALUES (${key}, 'running') ON CONFLICT (key) DO NOTHING RETURNING key`;
        if (!claimed.length) continue;
        try {
          const result = await m.run();
          await sql`UPDATE app_meta SET value = ${`${new Date().toISOString()} ${result}`} WHERE key = ${key}`;
          console.log(`[migration] ${m.key}: ${result}`);
        } catch (e) {
          await sql`DELETE FROM app_meta WHERE key = ${key}`; // let it retry next time
          throw e;
        }
      }
    })();
    running.catch((e) => {
      console.error("data migration failed", e);
      running = null;
    });
  }
  return running;
}
