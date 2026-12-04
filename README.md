# Stable Money Finance · Close Tracker

A simple shared to-do list for the finance team. It works on the web and in Slack.

## How to use it (for everyone on the team)

**On the website**
1. Sign in with your Slack account. You don't need a new password.
2. The charts at the top show the whole month-end close:
   - **Close progress:** % done, plus how many tasks are overdue, due in the next 2 days, due later, or have no date.
   - **Close timeline:** how many tasks were due by each day, against how many were actually done.
   - **By section** and **By person:** done, in progress, stuck, overdue and not started. Click a bar to filter the table below.
3. Click **+ Add task** to add one: the task, section, owner, due date, **priority (High / Medium / Low)**, status, reviewer and remarks.
4. In the table, change a task's **Priority** or **Status** with its dropdown. Click a task's name to edit anything else or to see its history.
5. Use the tabs to switch between **Pending**, **Overdue**, **Done** and **All**. You can also filter by owner, section, priority or search, and use **Download for Excel** to export the tracker.

**Your November close checklist is already included.** The first time the app runs on an empty database, it loads the 26 tasks from `data/november-2026-close-checklist.tsv`, along with their priorities. This happens only once, and never on top of existing tasks. To start with an empty tracker instead, set `SEED_CHECKLIST=false`.

**Bringing in your checklist (and next month's)**
1. Click **Import from Excel** (top right).
2. In your Excel or Google Sheet, select the rows **with the header row** and copy them.
3. Paste, click **Next: check tasks**, look over the preview, then click **Import**.

The importer reads these columns: Section, Schedule / Task, Owner, Due Date (such as `12-Dec-26`), Priority (High / Medium / Low; if blank, Medium), Status, Completed On, Reviewer and Remarks. It ignores *Days Left* and *Flag* because the tracker works those out itself. If you paste the same rows twice, the duplicates are skipped. The November close checklist is saved in `data/november-2026-close-checklist.tsv`.

Owners are matched to Slack accounts by first name. Shared rows such as "Avinash/Gokul/Shrineedhi" show up under each of those people.

**In Slack**
| Type this | What happens |
|---|---|
| `/task` | Opens a short form to add a task |
| `/task add Pay vendor invoices due:fri` | Adds a task for you (admins can add `@name` to give it to someone else) |
| `/task done 12` | Marks task 12 as done |
| `/task mine` | Shows your tasks |
| `/task help` | Shows everything else |

**Every morning at 9:00 AM IST, including weekends,** the Slack channel gets a **Pending tasks** message. It lists every open task, grouped by owner, and @mentions each owner so they're notified. Each task shows a flag (🔴 overdue, 🟠 due today, 🟡 due soon, 🟢 on track), whether it's in progress, and its latest remark. People can reply with `/task done 8`. Type `/task digest` to send the message right away.

---

## Put it live on Vercel (about 10 minutes, no coding)

You need a free **GitHub** account and a free **Vercel** account. Sign up for Vercel with GitHub to keep it simple.

### Part A: the tracker (required)
1. **Upload the code to GitHub.** On github.com, click **New repository**, name it `finance-close-tracker`, and choose **Private**. Click **uploading an existing file**, drag in everything inside this folder, and click **Commit changes**.
2. **Import it into Vercel.** On vercel.com, click **Add New → Project**, choose the `finance-close-tracker` repository, and click **Deploy**. The site shows an error until the database is added in the next step. That's expected.
3. **Add the database.** In the project, open **Storage → Create Database → Neon (Postgres)**, then **Connect** it to the project. This fills in `DATABASE_URL` for you.
4. **Set the first admin (you).** Go to **Settings → Environment Variables** and add:
   - `ADMIN_EMAIL`: your work email, for example `shrineedhi@stablemoney.in`
   - `ADMIN_PASSWORD`: a temporary password; change it after you first sign in
   - `ADMIN_NAME`: your first name as it appears on the checklist, for example `Shrineedhi`
   - `ALLOWED_EMAIL_DOMAIN` (recommended): `stablemoney.in`, so only company emails can be added
5. **Redeploy.** Go to **Deployments → ⋯ → Redeploy**.

Open your Vercel link and sign in with that email and password. Your 26 November-close tasks are already loaded.

### Adding the team (admins)
There's no public sign-up. Only people you add can sign in.
1. Click **Team** (top right), enter the person's **name** (use the same first name as on the checklist, e.g. *Gokul*) and **work email**, and click **Add & get link**.
2. Click **Copy message** and send it to them on Slack. The link works once and expires in 7 days.
3. They open it, choose their own password, and they're in.

The Team page also lets you **reset a password** (sends a new link and signs them out everywhere), **remove access** (takes effect immediately; their tasks stay), or make someone an admin.

### Who can change what
| | Admin | Task owner | Task reviewer | Everyone else |
|---|---|---|---|---|
| View all tasks and charts | ✓ | ✓ | ✓ | ✓ |
| Update status and remarks | ✓ | ✓ (own tasks) | ✓ (tasks they review) | 🔒 |
| Change title, due date, priority, section or reviewer | ✓ | ✓ (own tasks) | 🔒 | 🔒 |
| Add a task | ✓ (for anyone) | ✓ (for themselves) | | |
| Reassign owner, delete, import, manage team | ✓ | 🔒 | 🔒 | 🔒 |

The same rules apply in Slack. A Slack user is matched to their tracker account by email, so add people with the same email they use in Slack. Slack users without an account can only view tasks.

**Security:** passwords are stored hashed (scrypt), never in plain text. After 5 wrong passwords an account locks for 15 minutes. Sign-ins last 30 days, and removing someone or resetting their password signs them out straight away.

### Part B: Slack (optional; adds `/task` and the daily 9 AM pending list)
1. Open `slack-app-manifest.yml` and replace every `YOUR-APP.vercel.app` with your Vercel address.
2. Go to https://api.slack.com/apps and click **Create New App → From a manifest**. Choose the Stable Money workspace, paste the file, and click **Create**, then **Install to Workspace**.
3. In your finance channel, type `/invite @Stable Money Finance`.
4. Add these in Vercel → **Settings → Environment Variables**, then redeploy:

| Name | Where to find it |
|---|---|
| `SLACK_BOT_TOKEN` | Slack app → **OAuth & Permissions** → Bot User OAuth Token (`xoxb-…`) |
| `SLACK_SIGNING_SECRET` | Slack app → **Basic Information** → Signing Secret |
| `SLACK_CHANNEL_ID` | In Slack, right-click the channel → **View channel details**. The ID (`C…`) is at the bottom |
| `CRON_SECRET` | Any long random text. It protects the daily message |

Once Slack is connected, tasks @mention their owners.

**Costs:** the tracker fits within Vercel's and Neon's free plans for a team this size. The daily Slack message uses Vercel's cron, which the free plan allows once a day.

## All Slack commands

| Command | What it does |
|---|---|
| `/task` | Opens the new-task form |
| `/task add Post Nov accruals @priya due:fri p:high cat:close` | Adds a task. If you don't name an owner, it's assigned to you |
| `/task done 12` (or `done 12 13 14`) | Marks a task done |
| `/task doing 12` · `/task reopen 12` | Sets the task to Doing, or back to To do |
| `/task stuck 12 waiting on bank statement` | Marks a task Stuck and saves the reason |
| `/task assign 12 @rahul` / `me` | Reassigns a task |
| `/task due 12 eom` | Changes the due date |
| `/task note 12 sent to auditor` | Adds a dated note |
| `/task p 12 high` | Marks a task important (★) |
| `/task mine` · `list` · `overdue` · `today` · `show 12` | Lists tasks or shows one task (only you see the reply) |
| `/task digest` | Posts the daily summary now |
| `/task delete 12` | Deletes a task |

**Due dates** can be written as `today`, `tomorrow`, `fri` (the next Friday, or today if it's Friday), `+3`, `eom` (end of month), `10-dec` or `2026-12-10`.
**Categories:** AP, AR, Payroll, Reconciliation, Month-end close, Reporting, Tax & Compliance, Treasury, Audit, Other. Short forms work too, for example `cat:recon`, `cat:tax` or `cat:close`. To change the list, edit `CATEGORIES` in `lib/db.ts`.

## Daily digest schedule
The schedule is set in `vercel.json`: `"30 3 * * *"`. That is **03:30 UTC (9:00 AM IST), every day**. To skip weekends, change it to `"30 3 * * 1-5"`. Vercel cron times are always in UTC, so convert your local time. For example, 9 AM New York is `0 14 * * 1-5`, or `0 13 * * 1-5` during daylight saving time.

## Monthly close: tasks repeat every month
Each task belongs to a close month. In December the team works the **November close**, so tasks there are filed under November.

- **Automatic:** on the 1st of every month, the tracker opens the new close (on the 1st of January, the December close) by copying every task marked **Repeats every month** from the previous close. Owners, reviewers, sections and priorities carry over. Due dates keep the same day of the month (3 Dec becomes 3 Jan; the 31st becomes the last day of shorter months). Status resets to Not started and remarks are cleared. Slack gets a "December close has started" message.
- **Start early:** admins can click **Start <month> close** in the sidebar to open the next close before the 1st.
- **One-off tasks:** untick **Repeats every month** on a task and it won't be copied. Board cards show a "One-off" tag.
- **Past months:** click the title (e.g. "December 2026 close ▾") to switch to any earlier close. Nothing is deleted.
- Unfinished tasks from last month stay in last month's close and still appear in the daily Slack pending list until they're done.

## Branding
All branding is in `lib/brand.ts`: company name, team name, monogram and brand colour.
- **Logo:** put the logo file at `public/brand/logo.png`. It replaces the "SM" monogram in the header and on the sign-in page automatically. For an SVG, save it as `public/brand/logo.svg` and change `logo` in `lib/brand.ts`.
- **Brand colour:** change `accent` in `lib/brand.ts`, or set `NEXT_PUBLIC_BRAND_ACCENT=#xxxxxx` on Vercel. Buttons, highlights and the sign-in page follow it.
- **Slack app:** in the Slack app settings (Basic Information → Display Information), upload the same logo as the app icon.

## Local development
```bash
cp .env.example .env.local   # fill in DATABASE_URL + ADMIN_EMAIL/ADMIN_PASSWORD
npm install
npm run dev
```
To test Slack commands locally, expose your machine with a tunnel such as ngrok. Then point the slash command and interactivity URLs in the Slack app at the tunnel.

## Project layout
```
app/page.tsx                       dashboard (requires sign-in)
components/Dashboard.tsx           dashboard UI
app/api/tasks…                     task API used by the dashboard
app/api/slack/commands             /task slash command
app/api/slack/interactions         "Done" buttons + new-task form
app/api/cron/daily-digest          daily summary (Vercel Cron)
app/api/auth/…                     sign in, invite links, change password
app/team + app/api/users            Team page (admins): add people, reset, remove
lib/users.ts                       accounts, password hashing, lockout, invites
lib/permissions.ts                 who can change what (used by web and Slack)
lib/tasks.ts                       create/update/delete + audit log + channel notifications
lib/digest.ts                      daily summary content
lib/commands.ts                    slash-command parser
```
