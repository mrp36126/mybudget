# MyBudget

MyBudget is a local-first personal expense manager for South African Rand (ZAR). It does not track income. It has no backend, telemetry, or GitHub connection.

## Run on Windows

Install Node.js 24 or a compatible current LTS release. In VS Code, open the repository folder, then run these commands in the integrated PowerShell terminal:

```powershell
npm install
npm run dev
```

Open the local address printed by Vite, normally `http://127.0.0.1:5173/`.

To check the production build and its offline behavior:

```powershell
npm run build
npm run preview
```

Open the preview address, normally `http://127.0.0.1:4173/`. After its first load, the service worker caches the application shell so it can reload offline. The development server itself does not call external services.

Useful checks:

```powershell
npm run lint
npm test
npm audit
```

## Data and privacy

The CSV files are the portable source of truth. The files in `/data` are header-only templates, not financial records. The browser imports selected CSV files, validates the whole selection, then saves a working copy in IndexedDB on this device. Editing a record changes IndexedDB; it does not write to the files on disk or to GitHub.

After making changes, use the export selector and **Export** to download each updated CSV. Review the files, then replace the matching CSVs in `/data` yourself. Keep a backup before replacing anything. A **Full backup (JSON)** export includes all four record sets; restore only accepts this versioned format and adds records without overwriting existing ones. Duplicate or invalid restores are rejected as a whole.

Unexported changes exist only in this browser profile. Clearing browser site data, changing browser profiles, or using another device will not carry them over. Export updated CSVs and keep backups somewhere private.

The source directory `/data` is outside Vite's public assets and public-folder copying is disabled. A production build is checked to contain no CSV files. Never move financial files into `/public`, commit them to a public repository, or deploy personal records publicly.

The dashboard initially displays clearly labeled illustrative demo figures. They are isolated in `src/features/dashboard/demoData.ts`, are not saved or exported, and must not be treated as real expenses. Import your own CSVs to switch to local-data mode.

## CSV templates

Dates use ISO format (`YYYY-MM-DD`). Amounts are positive decimal values with at most two decimal places (for example, `12500.50`); do not include the `R` symbol or thousands separators. The app stores amounts internally as integer cents and displays them as `R 12,500.50`. Displayed dates use `DD/MM/YYYY`.

| File | Required columns |
| --- | --- |
| `data/expenses.csv` | `expense_id,date,description,category,amount,payment_method,notes,payment_id` |
| `data/monthly_payments.csv` | `payment_id,description,category,expected_amount,due_day,status,active,notes` |
| `data/categories.csv` | `category_id,category_name,description,active` |
| `data/historical_expenses.csv` | `record_id,date,description,category,amount,payment_method,payment_id,notes` |

`payment_id` may be blank for a one-time expense. `due_day` must be `1` or `20`. Payment `status` must be `Paid`, `Partially paid`, or `Outstanding`; `active` must be `true` or `false`. Payment status in the interface is calculated from linked expense transactions for the selected month.

Historical rows are kept separately from current expenses. Do not put the same transaction in both files: the importer detects matching date, description, category, amount, and payment reference across them. IDs must be unique. Imports with invalid rows, duplicate IDs, or duplicate transactions do not partially apply.

## Import, export, and restore

1. Select one or more CSV files with **Import CSV**. Files are identified by their column headers, so the four templates can be imported together.
2. Read every validation message. No records are saved unless all selected files pass.
3. Use the expense and monthly-payment views to edit local records. Deleting a record always requires confirmation; removing a recurring payment keeps its linked expenses.
4. Export the changed CSVs. Copy the downloads into `/data` only after reviewing them.
5. To make a backup, choose **Full backup (JSON)** and export. To restore, choose **Restore**, select a MyBudget backup, and review the result. Restore never silently replaces records.

## Vercel and deployment paths

Vite uses `/` as the default production base path, so the application, PWA manifest, service worker registration, JavaScript, and CSS load correctly when deployed to a Vercel root domain such as `https://mybudget-ten-gamma.vercel.app/`.

No `VITE_BASE_PATH` environment variable is required for Vercel. If a different deployment host requires a subdirectory, set `VITE_BASE_PATH` to that subdirectory with trailing slashes, for example:

```powershell
$env:VITE_BASE_PATH="/mybudget/"
npm run build
```

The GitHub Pages workflow sets `VITE_BASE_PATH=/mybudget/` for its deployment. Vite will generate subdirectory asset URLs and PWA scope values for that environment, while normal Vercel builds and local development continue to use root `/` paths.

## Private GitHub workflow

Keep the repository containing financial records **private**. The app does not contain a GitHub token and cannot write directly to GitHub from the browser.

After exporting updated CSVs and copying them into `/data`, review the change locally:

```powershell
git status
git diff -- data
```

Then commit and push using the private repository's normal Git workflow. Confirm the repository is still private before pushing. Never paste tokens into source files, browser code, or CSVs. Do not publish the built app with personal records; the build is intended to contain application assets only.

## Project checks and dependencies

The app uses React, TypeScript, Vite, Tailwind CSS, Recharts, Lucide React, PapaParse, date-fns, and IndexedDB (`idb`). Vitest and fake-indexeddb are used for tests. PWA support precaches the built application shell; local financial records remain in IndexedDB and are not part of that cache.

The current tests cover CSV schemas and amounts, invalid dates, duplicate detection, atomic import behavior, CRUD persistence, backup restore, and missing-aware historical comparisons.

## Supabase and access setup

1. Create a Supabase project. The organisation dashboard URL is not the project URL; copy `https://<project-ref>.supabase.co` from **Project Settings > API**.
2. In the Supabase SQL editor, run `supabase/migrations/20261226080000_multi_user_auth.sql`.
3. Enable email/password authentication in **Authentication > Providers**.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env.local` for local development and to the Vercel project environment variables.
5. Set the Supabase redirect URLs for the deployed Vercel URL and `http://localhost:5173`.

The configured administrator email is `pierrejbotha@outlook.com`. New signups start as pending. The administrator sees pending requests and can approve or reject them in the app; rejected users cannot enter. Row-level security limits every user's financial records to their own account.

## Shared savings goals

The **Savings** workspace tab lets approved users create savings goals, set a target amount and optional target date, invite approved users to a goal, and record contributions.

Each contribution includes its amount, date, optional note, and the authenticated user who contributed it. The goal card combines all member contributions into a total and progress percentage.

Each goal includes an email action. Enter a recipient name and email address to open the email client with a savings update containing monthly contribution totals and the overall amount saved to date.

Before using Savings, run the migration at:

```text
supabase/migrations/20261226093500_savings_goals.sql
```

After running the migration, confirm that these endpoints are available in Supabase:

- `public.savings_goals`
- `public.savings_goal_members`
- `public.savings_contributions`
- RPC function `public.list_approved_users`

If Supabase reports a 404 for the `/rest/v1/savings_goals` or `/rest/v1/rpc/list_approved_users` paths, the migration has not been applied successfully. Re-run the migration in the Supabase SQL editor, then reload the app. The Chrome `contentscript.js`/ObjectMultiplex messages are normally browser-extension warnings and are unrelated to the application or Supabase requests.

Only approved users can be invited. A goal's creator may invite or remove members, while invited members can view the goal and add or delete their own contributions. Savings goals and contributions are private to their invited members.

## Money owed to me

The **Money owed to me** workspace tab records balances owed to the signed-in user. Each debt includes:

- Person name
- Optional email address
- Amount
- Description
- Debt month
- Paid or outstanding status

Use **Send invoice** to open the person's email client with a pre-filled professional invoice containing an invoice number, issue date, billing details, itemized outstanding items, and a combined amount due. Items are grouped by person name and email address. Paid items are excluded. Use the status switch to mark individual debt items paid or unpaid.

Before using this tab, run:

```text
supabase/migrations/20261226130000_debt_tracking.sql
```

Debt records are private to the authenticated user through Supabase Row-Level Security.
