# Garage Sale — read this before editing

The live product is the Next.js app in [`web/`](web/). Site: [https://garagesale.run](https://garagesale.run). Garry is a Grok Bot, not code in this repo. Its live instructions are [`docs/GARRY.md`](docs/GARRY.md).

[`https://garagesale.run/AGENTS.md`](https://garagesale.run/AGENTS.md) is generated from [`web/lib/agentGuide.js`](web/lib/agentGuide.js). The blocks between `<!-- shared:... -->` in `docs/GARRY.md` must match `SHARED` in that file. After changing either, run `node web/scripts/sync-garry.mjs`. A test fails when they differ. The repo-root [`AGENTS.md`](AGENTS.md) is only for coding agents. It is not the live bot guide, and nothing serves it.

## Distribution upgrade

Before teaching Garry to find Facebook Groups, draft a sell post per group, or route an item to more than Facebook Marketplace, read:

1. [`docs/context/README.md`](docs/context/README.md) — how this set fits the live app
2. [`docs/context/fb-groups-agent.md`](docs/context/fb-groups-agent.md) — item-aware group discovery, vetting, the directory, the approval slate, guardrails
3. [`docs/context/marketplace-routing.md`](docs/context/marketplace-routing.md) — free-first channel order by ship class
4. [`docs/context/channel-sync-and-inbox.md`](docs/context/channel-sync-and-inbox.md) — one listing row per platform, check-in metrics, the shared inbox, and delist-on-sold

Those files are a build spec for a future change. They are not instructions for an installed Garry. Do not paste them into `docs/GARRY.md` or `SHARED` until the app can store the new results and a person can approve each post and each reply. Until then, Garry posts to Facebook Marketplace only, and only after an `approved` event.

## Do not revive

[`docs/garry/HANDOFF-FLIPPING.md`](docs/garry/HANDOFF-FLIPPING.md) and the README section "Market work kept off main" name routes that are gone from `main`: `/api/surplus`, `/api/feed`, `/api/worker/check`, `/api/drive/refresh`, `/api/scout/config`, `/api/bankroll`. Group and channel work extends the current job, event, and approval flow. It does not bring those routes back.

Python under `pi_server/`, `app/main.py`, and the root `vercel.json` are the old Pokédex. The Garage Sale site does not import them.
