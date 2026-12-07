# LendLoop

A shared tool wall for a neighborhood. Neighbors list the tools they're happy to lend, ask each other for dates, and bring things back. An n8n automation layer tells people when something happens to their request, nudges borrowers who are late, and reports its own failures to the admin view.

![The public tool wall](docs/screenshots/wall.jpg)

| Loan timeline | Admin automation view |
|---|---|
| ![A loan's timeline with its automatic notifications](docs/screenshots/timeline.jpg) | ![Admin automation tab: each notification, its status and tries](docs/screenshots/admin.jpg) |

**Stack:** Next.js 16 (App Router) · Clerk · Convex · self-hosted n8n in Docker · Discord as the notification channel.

## What you can do

- **Anyone:** see the wall (tool names and categories only, and which ones are out).
- **Signed in:** list your tools; ask to borrow someone else's for a date range; cancel your request; approve, decline or mark returned on requests for your tools; follow every loan's timeline, including each automatic message and retry.
- **Admin:** see all loans, remove any listing, mark Trusted Lenders, and watch automation health: delivery rate, failed runs, and **Retry now** on a notification that gave up.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js + Clerk] -- queries, mutations<br/>Clerk JWT --> C[(Convex<br/>data, rules, outbox)]
  C -- "Workflow A: signed POST<br/>N8N_OUTBOUND_SECRET" --> N[n8n<br/>Docker + tunnel]
  N -- "Workflows B and C: signed GET/POST<br/>N8N_INBOUND_SECRET" --> C
  N --> D[Discord channel]
```

Three layers, one rule: **Convex is the only place that decides anything.** The browser only talks to Convex. n8n never touches the database; it calls three signed HTTP endpoints.

| Workflow | Direction | What it does |
|---|---|---|
| **A · Request notification** | Convex → n8n | Every loan change (requested, approved, declined, cancelled, returned, tool removed) tells the one person who needs to know. |
| **B · Overdue reminders** | n8n → Convex | Daily at 9:00 UTC: fetches overdue loans, reminds each borrower, writes each result back. |
| **C · Error handler** | n8n → Convex | Error Workflow for A and B: stores the failure (shown in the admin view) and alerts Discord. |

### Life of one request

1. Ben asks to borrow Olive's ladder. `loans.request` checks the rules (not your own tool, valid dates, no clash with an approved loan) and, **in the same transaction**, inserts an `automationEvents` row (`dedupeKey = loanId:requested`, status `queued`) and schedules `notify.send`.
2. `notify.send` builds the payload for Olive only (`{ eventId, type, toolName, recipientName, recipientEmail, dates }`, never Ben's details), signs it, and POSTs it to n8n with a 10-second timeout.
3. Workflow A recomputes the signature over the raw body, rejects anything stale or wrong with 401, posts the message to Discord (3 tries), and responds 200.
4. Convex marks the event `sent`. On any failure it retries after 1, 2, 4 and 8 minutes, then marks it `failed`, where it shows on the loan's timeline and in the admin view with **Retry now**.

## Run it locally

You need Node 20+, Docker Desktop, a free [Clerk](https://clerk.com) app, a free [Convex](https://convex.dev) account, a free [ngrok](https://ngrok.com) account (one static domain is included), and a Discord channel webhook.

### 1. App, Clerk and Convex

```bash
npm install
npx convex dev            # first run: log in and create a deployment; leave it running
```

In the Clerk dashboard, turn on the **Convex integration** (Configure → Integrations → Convex) and copy the **Frontend API URL**. Then:

```bash
cp .env.example .env.local    # add the two Clerk keys; `npx convex dev` already wrote the Convex ones
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
npm run dev                   # http://localhost:3000
```

Sign in once, then make yourself admin and add the demo neighborhood:

```bash
npx convex run users:makeAdmin '{"email":"you@example.com"}'
npx convex run seed:run       # 4 neighbors, 8 tools, a loan in every state (one overdue)
```

### 2. n8n

```bash
cd n8n
cp .env.example .env          # fill it in: see the comments, and the table below
docker compose up -d          # n8n on http://localhost:5678; create the owner account there
ngrok http --url=<your-static-domain>.ngrok-free.app 5678
```

Convex runs in the cloud and can't reach `localhost`, so Workflow A's webhook needs the tunnel. Workflows B and C only call out to Convex and work without it.

Import and publish the three workflows (they read every secret from `$env`, so there's nothing to fill in inside n8n):

```bash
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=LLerrorHandler01
docker compose exec n8n n8n publish:workflow --id=LLoverdueRemind1
docker compose exec n8n n8n publish:workflow --id=NhvSUqOmFHEkzMqf
docker compose restart n8n
```

Finally, point Convex at n8n with the same secrets you put in `n8n/.env`:

```bash
npx convex env set N8N_WEBHOOK_URL https://<your-static-domain>.ngrok-free.app/webhook/lendloop-notify
npx convex env set N8N_OUTBOUND_SECRET <value>
npx convex env set N8N_INBOUND_SECRET <value>
```

Ask to borrow a seeded tool: a message reaches your Discord channel within a few seconds, and the loan's timeline shows it as delivered.

### Tests

```bash
npm test          # convex-test + Vitest: permissions, state machine, signing, outbox, retries, idempotency
npx tsc --noEmit && npm run lint
```

## Environment variables

| Name | Where | What it does |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk sign-in. |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Written by `npx convex dev`. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Lets Convex verify Clerk's tokens (`convex/auth.config.ts`). |
| `N8N_WEBHOOK_URL` | Convex env | Workflow A's public webhook URL, through the tunnel. |
| `N8N_OUTBOUND_SECRET` | Convex env **and** `n8n/.env` | Signs Convex → n8n. |
| `N8N_INBOUND_SECRET` | Convex env **and** `n8n/.env` | Signs n8n → Convex. |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts n8n's stored credentials. Set once. |
| `N8N_PUBLIC_URL` | `n8n/.env` | The tunnel URL, so n8n shows the right webhook URLs. |
| `CONVEX_SITE_URL` | `n8n/.env` | Your `https://<deployment>.convex.site`, where Workflows B and C call. |
| `DISCORD_WEBHOOK_URL` | `n8n/.env` | The channel all three workflows post to. |

Generate each secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Only the `.env.example` files are committed.

## Security decisions

- **Every permission check lives in Convex.** `userQuery`/`userMutation` and `adminQuery`/`adminMutation` (built on `convex-helpers`) resolve the caller from the Clerk JWT; no function takes a user id as an argument. The Next.js proxy and the hidden buttons are UX only. Tests cover the matrix: nobody edits another person's tool, decides on someone else's request, or calls an admin function.
- **A state machine guards every loan change** (`convex/lib/loans.ts`), so a returned loan can't be approved, a declined one can't be returned, and so on.
- **HMAC-SHA256 with a timestamp, both directions.** The signature covers `"<unix seconds>.<raw body>"` and travels in `X-LendLoop-Timestamp` / `X-LendLoop-Signature`. Anything more than 5 minutes off is rejected, which bounds replays.
- **Separate secret per direction**, so leaking n8n's inbound secret can't forge a notification, and the other way round.
- **Verify the raw bytes.** Workflow A's webhook keeps the raw body and checks the signature before parsing; Convex reads `req.text()` before `JSON.parse`. Re-serialized JSON would not match.
- **Constant-time comparison:** `crypto.timingSafeEqual` in n8n, `crypto.subtle.verify` in Convex.
- **Fail closed.** A missing secret means 503 in Convex and 401 in n8n, never "allow".
- **No pings from user text.** Every Discord post sends `allowed_mentions: { parse: [] }`, so a tool named "@everyone" can't ping the channel.
- **The n8n editor listens on `127.0.0.1` only**; the tunnel exposes just what it forwards.
- **No secrets in workflow JSON.** Workflows read `$env`; the repo's exports were grepped for webhook URLs and keys before committing.

## Data minimization

- The public wall query returns `{ _id, name, category, onLoan }` and nothing else: no owner, condition or description until you sign in.
- Every query returns an explicit projection; the browser never receives an email address, including on loan timelines (a test checks this).
- Each workflow payload carries only the recipient's details. The Discord messages use first names only; `recipientEmail` and `borrowerEmail` are in the payloads for when a mail step replaces Discord.
- n8n keeps execution data only for failed runs, and prunes it after 7 days.
- Raw automation errors are shown to admins only; lenders and borrowers see "couldn't notify, retrying".

## Reliability

- **Outbox pattern.** The loan change and its `automationEvents` row commit together, so a crash can't lose a notification or send one for a change that rolled back. A retry re-sends; it never repeats the change.
- **Retries at every hop.** Convex retries with backoff (5 tries); each n8n HTTP node has Retry On Fail (3 tries); Convex endpoints are idempotent so n8n can retry them freely.
- **Idempotency keys.** `loanId:notice` for notifications, `overdue:{loanId}:{YYYY-MM-DD}` for reminders (a re-run of Workflow B the same day sends nothing new), `failure:{executionId}` for failure reports. Convex mutations are serializable transactions, so two concurrent retries can't both insert.
- **No silent failures.** A notification that gives up is `failed` on the loan's timeline and in the admin view. A reminder that fails is written back as `failed` and tried again at the next daily run. A workflow that crashes triggers Workflow C, which records it in Convex and alerts Discord.

## Trade-offs

- **Discord stands in for email.** It's free, needs no domain or SMTP setup, and shows the flow end to end. Swapping the "Post to Discord" nodes for an email node is the only change; the payloads already carry the address.
- **Replays inside the 5-minute window** are possible for a captured request. Every endpoint n8n calls is idempotent, so a replay changes nothing; a nonce table would close it if a non-idempotent endpoint is ever added.
- **A lost 200 means a duplicate message.** If n8n delivers but its response never reaches Convex, the retry sends again. n8n could dedupe on `eventId`, which stays the same across retries and on Retry now.
- **Full table scans** in the admin views and the wall. Fine for one neighborhood; paginate past a few thousand rows.
- **"Overdue" uses UTC days**, and the reminder runs at 9:00 UTC, not each borrower's local morning.
- **Workflow ids are fixed** in the exported JSON so the Error Workflow link survives a fresh import.

## What I'd change for production

- **Secrets:** rotate with a key id (`kid`) header so two secrets are valid during a rotation; keep them in a secret manager.
- **n8n hosting:** a managed instance or queue mode with Postgres instead of SQLite, behind HTTPS with an IP allowlist instead of a dev tunnel.
- **Email:** a real provider with SPF/DKIM, and per-user notification preferences.
- **Abuse limits:** rate limits on borrow requests and the HTTP endpoints; an audit log of admin actions.
- **Observability:** Sentry, Convex log streams, alerting on the failed-events count.
- **Users and time:** sync Clerk profile changes through a Svix-verified webhook; per-user timezones for "overdue" and reminder time.
- **Delivery:** separate dev, staging and prod deployments, with CI (`.github/workflows/ci.yml`: typecheck, lint, tests) gating merges.

## Repo layout

```
app/                    public wall, /app/* pages, admin
components/ lib/        UI pieces, formatting, activity text
convex/
  schema.ts http.ts     tables; the three signed endpoints for n8n
  loans.ts tools.ts users.ts admin.ts automation.ts notify.ts seed.ts
  lib/                  auth wrappers, hmac, loan rules and state machine, outbox
  *.test.ts             convex-test suites
n8n/
  docker-compose.yml .env.example
  workflows/            request-notification, overdue-reminders, error-handler
```
