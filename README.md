# Garage Sale

Garage Sale helps one person sell and buy on Facebook Marketplace. You snap a photo, or you type what you want. Your own Grok Bot, named Garry, identifies the item, looks up prices, writes the listing, and drafts replies to buyers. You approve every post and every reply.

Live site: [https://garagesale.run](https://garagesale.run)

The app is Next.js in [`web/`](web/). The homepage says it was built in 2.5 hours with Grok Bot at the [Grok Bot Hackathon](https://luma.com/x0qss5av?tk=Mdaf1N) in Austin on October 19, 2026. Built by [Adam Pang](https://adampang.com). Commit `b0fcdc1` (November 25, 2026) says this is the site that won that hackathon.

The site footer still links [github.com/adamtpang/grokbothackathon](https://github.com/adamtpang/grokbothackathon). That address is this repository.

## What it does

Garry is a Grok Bot each person installs on their own account. The install link is in [`web/lib/garry.js`](web/lib/garry.js). Garry's instructions are [`docs/GARRY.md`](docs/GARRY.md). The bot itself is not code in this repo.

1. Garry asks for an account with `POST /api/garry/register-request` and sends you an approve link. The first 25 accounts need no invite. `GS_BETA_SEATS` changes that cap. An invite code still works after the cap is full.
2. You open the link and press **Approve**. That makes the account and signs your browser in. Garry then collects its key, once. The link works for 30 minutes. There is no password in this app.
3. You sign in to Facebook inside Garry's browser. The app does not store the Facebook password.
4. A photo on `/` or `/sell` creates a sell job. Garry can also create one from a photo you send it, with `POST /api/jobs`. Several photos become a batch at `/batch/[id]`.
5. Garry identifies the item, looks up prices, and writes a listing. The job page shows the log. It stops at your approval, and Garry sends you a link to a page where you can edit the draft.
6. **Approve & post** is the only path that asks Garry to publish. Garry posts from your Facebook in its browser, then stores the Marketplace link.
7. When a buyer writes, Garry drafts a reply. The reply goes out only after you approve that draft.
8. A buy query on `/buy` creates a buy job. Garry searches Marketplace and shows deals. The instructions say Garry does not contact the seller.

The first 10 approved items are free. An item counts when you approve it. After that, Stripe Checkout sells 100 more items for $10. The numbers are in [`web/lib/pack.js`](web/lib/pack.js). With no Stripe keys, checkout answers `Paying isn't switched on yet.`

## Stack

The Garage Sale app uses:

- Next.js 14.2.15 and React 18.3.1
- Vercel Blob (`@vercel/blob` 0.27.3) for jobs, photos, and the deals feed
- Stripe Checkout for item packs, when the Stripe keys are set
- The xAI API for the on-site helper, when `XAI_API_KEY` is set. With no key, the helper answers from [`web/lib/docs.js`](web/lib/docs.js)

Python, FastAPI, and Redis belong to the dex in the last section.

## Architecture

`web/` is the site. These pages are in `web/app/`:

| Path | Role |
| --- | --- |
| `/`, `/sell`, `/buy` | Photo upload and buy query |
| `/job/[id]` | One item: log, price, approval, buyer replies |
| `/batch/[id]` | Several photos from one upload |
| `/dashboard` | Recent jobs for the signed-in account |
| `/deals`, `/deal/[src]/[idx]` | Stored scout feed and one deal |
| `/conversations` | Buyer threads on your jobs |
| `/connect` | Install Garry, sign-in, item balance |
| `/enter/[code]` | One-time sign-in link |
| `/approve/garry/[token]`, `/approve/item/[token]` | Approve a new bot, or one listing |
| `/account/invites` | The site owner makes an invite code |
| `/docs` | API docs |
| `/example/[slug]` | Sample listings |
| `/about` | Short hackathon note |

A new job is written to Vercel Blob by [`web/lib/store.js`](web/lib/store.js). Each write is a new object under `jobs/<id>/`. The newest object is the job.

If the job has an account, [`web/lib/wake.js`](web/lib/wake.js) POSTs to the webhook that account's Garry registered. The webhook URL and key are stored encrypted. If the job has no account, `fireWebhook` POSTs to `GST_WEBHOOK_URL` when that variable is a valid URL.

Garry claims one piece of work with `POST /api/jobs/<id>/dispatched` before doing it, then reports `POST /api/jobs/<id>/done`. Events are `created`, `answered`, `approved`, `find_groups`, `target_approved`, and `reply_approved`. [`docs/GARRY.md`](docs/GARRY.md) is the sequence.

An account job can be approved only by that account's session, or by the approve link made for that one item. A bot cannot move an account's item past approval. A job with no account can be approved only with the owner key (`GS_OWNER_KEY`, or `GS_LEDGER_KEY` if the owner key is unset). Those checks are `canAct` in [`web/lib/accounts.js`](web/lib/accounts.js) and `linkApproves` in [`web/lib/tokens.js`](web/lib/tokens.js).

For agents, the site serves [`/AGENTS.md`](https://garagesale.run/AGENTS.md), [`/llms.txt`](https://garagesale.run/llms.txt), and an OpenAPI 3.1 spec at [`/api/openapi.json`](https://garagesale.run/api/openapi.json). All of them come from one list, [`web/lib/endpoints.js`](web/lib/endpoints.js), and a test checks it against the real routes.

`GET /api/deals` is public. `POST /api/deals` requires the header `x-worker-key` to match `GST_WORKER_KEY`.

Account records (keys, invites, sign-in codes, item counts) go through [`web/lib/kv.js`](web/lib/kv.js). Keys and codes are stored as SHA-256 hashes. With `BLOB_READ_WRITE_TOKEN` they go to Blob. Without it they go to files under `web/.data/kv`.

The Vercel project named in [`docs/garry/SETUP.md`](docs/garry/SETUP.md) is `garagesale.run`. Its ignore rule is [`web/vercel.json`](web/vercel.json), which runs [`web/scripts/ignore-build.sh`](web/scripts/ignore-build.sh). Production builds when something under `web/` changed. Preview builds are skipped.

## Run it locally

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The home page can render without a Blob token. It falls back to the labeled example tiles when the deals feed is empty.

Creating a job or uploading a photo calls Vercel Blob and needs `BLOB_READ_WRITE_TOKEN`. Account records still save under `web/.data/kv` when that token is absent.

Tests, from `web/`:

```bash
npm test
```

That runs `node --test` on `lib/*.test.mjs` (accounts, approvals, the agent API, billing, item packs, and webhooks).

## Environment

Set these on the host. None of them belong in the repo.

| Variable | What it does |
| --- | --- |
| `BLOB_READ_WRITE_TOKEN` | Jobs, photos, the deals feed, and account records |
| `GST_WORKER_KEY` | `x-worker-key` for the site owner's bot. Also the fallback secret for sessions and webhook encryption |
| `GST_WEBHOOK_URL`, `GST_WEBHOOK_KEY` | Wake the site owner's bot. `GST_WEBHOOK_HEADER` defaults to `Authorization`. `GST_WEBHOOK_PREFIX` defaults to `Bearer ` |
| `GS_SESSION_SECRET` | Signs sessions and encrypts stored webhooks. Falls back to `GST_WORKER_KEY` |
| `GS_OWNER_KEY` | Lets the owner approve jobs that have no account. `GS_LEDGER_KEY` is the fallback |
| `GS_BETA_SEATS` | Open accounts before an invite is required. Default 25. `0` requires an invite |
| `GS_ADMIN_ACCOUNTS` | Account ids, separated by commas, that can make invites without the owner key |
| `GARAGESALE_BASE_URL` | Origin used when building sign-in and approve links. Otherwise the request origin is used |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout and the signed webhook at `/api/billing/webhook`. Both must be set or payments stay off |
| `XAI_API_KEY` | On-site helper. `XAI_MODEL` defaults to `grok-4-fast-non-reasoning` |

## Context for a distribution upgrade

How a future change should find Facebook Groups for one item, draft a post per group, offer free listing sites before paid ones, and then track, answer, and delist those listings is in [`docs/context/README.md`](docs/context/README.md). A coding session should start at [`CLAUDE.md`](CLAUDE.md). Those files are a spec. They are not Garry's live instructions. Live instructions stay in [`docs/GARRY.md`](docs/GARRY.md).

## Also in this repository

These programs sit beside the Next.js app in the same git history.

### Pokédex for people

The first commit, `bf30443` on October 19, 2026, is a FastAPI app. `pyproject.toml` names it `pokedex-for-people`. Those files have not changed since that commit.

You scan a person's LinkedIn, X, or Luma QR after they agree. The hub researches them and a person approves the follow-up. Seen means scanned. Caught means the follow-up was approved. [`pi_server/images.py`](pi_server/images.py) dithers a consented photo into a 160×144 four-green sprite. That file says the whole frame is reduced, and that nothing there detects or recognizes a face.

The hub is [`pi_server/`](pi_server/) (dex UI, `/scan`, REST, and MCP). [`app/main.py`](app/main.py) exports that app for Vercel. The root [`vercel.json`](vercel.json) sets `app/main.py` to a 30 second limit. [`pyproject.toml`](pyproject.toml) sets the same entrypoint, `app.main:app`.

A Raspberry Pi can be a thin client. It talks to `HUB_URL`, and it can clock a Game Boy link cable. The ROM is [`gameboy/approval.gb`](gameboy/approval.gb). Pins and the level shifter are in [`gameboy/PROTOCOL.md`](gameboy/PROTOCOL.md).

Python 3.11 or newer.

```bash
pip install -r requirements.txt
python3 -m pi_server --mock
```

Open [http://127.0.0.1:8741](http://127.0.0.1:8741). `--mock` does not open GPIO.

Storage, from [`pi_server/store.py`](pi_server/store.py): Upstash REST (`KV_REST_API_URL` and `KV_REST_API_TOKEN`, or the `UPSTASH_REDIS_REST_*` pair), then `REDIS_URL`, then SQLite at `data/dex.sqlite` on a laptop. On Vercel with none of those set, the dex stays in memory. `BLOB_READ_WRITE_TOKEN` stores photos. `DEX_STORE` can force `memory` or `sqlite`.

```bash
python3 -m pytest -q
```

### Static landing page

[`landing/index.html`](landing/index.html) is a standalone page titled Garage Sale Town. No file under `web/` references it. Its copy says you approve a listing by pressing A on a Game Boy.

### Relay

[`relay/relay.py`](relay/relay.py) polls `/api/pending` and wakes a Grok Bot worker. The base URL in that file is `https://grokbothackathon.vercel.app`. It reads key files from `/workspace/gst/`. Account jobs on the current site use the webhook in `web/lib/wake.js`.

### Market work kept off main

On November 25, 2026, commit `b0fcdc1` restored the October 19 tree and left later market work on the branch `flipping-market` and the tag `flipping-market-2026-11-25`. [`docs/garry/HANDOFF-FLIPPING.md`](docs/garry/HANDOFF-FLIPPING.md) says the market tier list, targets, selling, surplus board, and the old worker API are on that branch. It also says these routes are gone from `main`: `/api/surplus`, `/api/feed`, `/api/worker/check`, `/api/drive/refresh`, `/api/scout/config`, and `/api/bankroll`.
