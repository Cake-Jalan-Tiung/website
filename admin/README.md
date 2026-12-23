# Sarang

The company's own admin for Cake Jalan Tiung: people, hours, leave, payroll and the calendar, built on Malaysian rules. Sarang is Malay for nest; the shop is named after a bird. It lives at `admin.cakejalantiung.app`.

It is a separate Worker with its own database and file store. Nothing the public shop runs can reach a salary or an IC number.

## Who sees what

| | Staff | Manager | Owner |
| --- | --- | --- | --- |
| Own hours, leave, payslips, details, notifications; the calendar | ✓ | ✓ | ✓ |
| Everyone's hours, overtime and leave; adding events | | ✓ | ✓ |
| Pay, IC, bank and tax details of others; payroll; settings; the record of who did what | | | ✓ |

- Every service checks this itself, in `*.server.ts`. The pages only hide what a person can't use.
- Nobody but an owner decides on their own hours or leave. The last owner can't be demoted or shut out.
- People sign in with a six-digit code sent to their email, or a passkey. There are no passwords, and nobody can register: an owner adds them.

## Running it here

Needs Node 22.18 or later and pnpm. Run everything from this folder.

```bash
pnpm install
cp .dev.vars.example .dev.vars   # then set AUTH_SECRET: openssl rand -hex 32
pnpm db:migrate:local            # create the local database
pnpm dev                         # http://localhost:5189
```

Sign in as the `OWNER_EMAIL` in `.dev.vars`. No email leaves your machine: the code is printed in the dev server's log.

| Command | What it does |
| --- | --- |
| `pnpm dev` | The admin on the Workers runtime, with hot reload |
| `pnpm test` | The payroll rules in Node, and every service against a real D1 in workerd |
| `pnpm typecheck` | Generates Worker types, then type-checks |
| `pnpm build` | Production build |
| `pnpm db:generate` | Writes a migration after `src/db/schema.ts` changes |
| `pnpm deploy` | Deploy to Cloudflare |

## Project map

```
src/
  routes/       pages, and the downloads under files/
  shell/        the frame: the list of modules, and what to show when something fails
  home/         the clock and the home page
  people/       staff records, pay rates, tax details
  attendance/   clocking in and out, timesheets, overtime
  leave/        kinds of leave, balances, requests
  payroll/      payslips, exports, and statutory/: EPF, SOCSO, EIS and PCB
  calendar/     events and public holidays
  company/      settings, outlets, the activity record
  notify/       notifications and email
  auth/         sign-in and roles
  server/       what every server call goes through
  db/           schema
  ui/           forms, money, page layout
themes/         the theme's settings; change it with the Astryx theme editor
migrations/     D1 schema and first settings, applied in order
```

**Adding a module** (POS, CRM): a folder beside these with its services and server functions, its pages under `src/routes/_app/`, and one entry in `src/shell/modules.ts`, which puts it in the menu for the roles that may use it.

## How payroll works

1. A month's payroll is a draft worked out live from pay rates, hours, approved overtime, leave and added items.
2. Finalising stores every payslip as it was seen, and tells staff. If a figure moved since the page was opened, it refuses and shows the new one.
3. A final month's records are locked. An owner can reopen the newest one.

Money is integer sen throughout. Each statutory file names the source of its rates in a comment.

**When the law changes,** the rates are in `src/payroll/statutory/` and the leave and overtime rules in `src/leave/rules.ts` and `src/attendance/time.ts`. Rates that change on a date keep the old ones for earlier months. PCB has a schedule for each year. A year without its own uses the latest one, and the payroll page says so: load the new schedule once LHDN publishes it.

**Exports.** Only the PCB file is in the official upload format (LHDN's CP39 text file). The bank, EPF and SOCSO files are spreadsheets to work from. Not built: EA forms and the HRD levy.

## Deploying

Uses the [`cf`](https://developers.cloudflare.com/cf/) CLI, signed in to the account in `cloudflare.config.ts`.

```bash
pnpm exec cf d1 migrations apply <database-id>   # when migrations/ has a new file; the ID is in cloudflare.config.ts
pnpm deploy
```

The Worker needs two secrets, set with `pnpm exec cf workers secrets update <NAME> --worker cakejalantiung-admin`:

| Secret | What it is |
| --- | --- |
| `AUTH_SECRET` | Signs sessions and sign-in codes: `openssl rand -hex 32`. Changing it signs everyone out |
| `OWNER_EMAIL` | The first person in. Signing in with this address makes them an owner, once. More owners are added under People |

A new installation also needs its own database and bucket, named as in `cloudflare.config.ts` (`cf d1 create --name …`, `cf r2 buckets create --name …`), and its first deploy takes both secrets from a file: `pnpm exec cf deploy --secrets-file .prod.vars`. Git ignores that file; delete it afterwards.
