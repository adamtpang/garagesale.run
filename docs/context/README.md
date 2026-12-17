# Context for upgrading distribution

This folder is the spec for the next Garage Sale distribution upgrade: an item-aware Facebook Group finder, a per-group sell draft, a free-first list of other places to list the same item, and the life of those listings after they go up (metrics, one inbox, and taking the others down when one sells).

It is for a Claude Code (or other coding-agent) session editing `adamtpang/garagesale.run`. An installed Garry does not read this folder. Garry reads [`docs/GARRY.md`](../GARRY.md) from `main`, and [https://garagesale.run/AGENTS.md](https://garagesale.run/AGENTS.md). Leave both of those alone until the app can store the new fields and a person can approve each group. The safety block in [`web/lib/agentGuide.js`](../../web/lib/agentGuide.js) is copied into `docs/GARRY.md` by `node web/scripts/sync-garry.mjs`. Edit one without the other and the test fails.

| File | What it decides |
| --- | --- |
| [fb-groups-agent.md](fb-groups-agent.md) | How to expand buyers beyond the item title, which groups are worth a draft, where vetted groups are stored, how the seller approves a slate, and what Garry must not do |
| [marketplace-routing.md](marketplace-routing.md) | Which $0 channels come first for a heavy local item vs a small shippable part, and which paid sites stay labeled and unpurchased |
| [channel-sync-and-inbox.md](channel-sync-and-inbox.md) | One `channel_listings` row per platform or group, the check-in that records real metrics, the shared buyer inbox, and delisting the other live rows when one sale lands |

## What is live today

A sell item is a job. `POST /api/jobs` accepts `kind: "sell"`, `images`, `notes` (max 2000), `price_hint` (dollars the person hopes for, not a comp), and `location` (a city or area, max 200, never a street address). Garry reports progress with `POST /api/jobs/<id>/events`. A `result` is shallow-merged onto `job.results`. Sell stages are `identifying`, `researching`, `writing`, `awaiting_approval`, then, only after the person approves, `posting` and `live`.

Moving an account's sell job to `approved`, `posting`, or `live` before `approved_at` is rejected (`skipsApproval` in [`web/lib/newJob.js`](../../web/lib/newJob.js)). Putting an approved job back to `awaiting_approval` is also rejected. The person's **Approve & post** button (`POST /api/jobs/<id>/approve`, or the token page [`web/app/approve/item/[token]`](../../web/app/approve/item/[token]/ApproveItem.js)) is what sets `approved_at`, counts one item (`takeItem` in [`web/lib/items.js`](../../web/lib/items.js)), and queues the `approved` event. That event means "post this Facebook Marketplace listing now." It does not mean "also post to groups."

Anyone who has a job id can read the job. The Never list in `docs/GARRY.md` forbids a home address, phone number, or email on an item. Group records have the same rule. Blob writes, including the KV helper, use `access: 'public'`.

The first 10 approved items are free, then 100 for $10 (`web/lib/pack.js`). That pack is the app's fee. It is not a Facebook, Craigslist, or eBay fee. `POST /api/billing/checkout` is person-only. Garry never calls it.

## Build order

1. Pure helpers and tests, in the style of `web/lib/newJob.js`: ship class, three-ring queries, group eligibility and score, channel list. No network.
2. Store shared group facts with `saveVersioned` / `readLatest` in [`web/lib/store.js`](../../web/lib/store.js). Store one account's join state and outcome counts with `kvPut` under a path that matches `^[a-z0-9-]+/[a-z0-9]+\.json$`.
3. Have the `created` handler post `item_brief`, `channels`, and `group_slate` results. Show the slate. Post nothing extra.
4. Add a person-only approve route that releases one group at a time and queues `group_approved`. Wire the stall path the way `approved` and `reply_approved` already work.
5. Only then add the new steps to `docs/GARRY.md` and the matching `SHARED` text, and run `node web/scripts/sync-garry.mjs`.
6. When a channel besides Marketplace can actually be drafted, update the `cant` row in [`web/lib/docs.js`](../../web/lib/docs.js) and the "Not a fit" line in [`web/lib/agent.js`](../../web/lib/agent.js). Those lines say Marketplace only today, and they should stay true of what is shipped.
7. Track each live place as a `channel_listings` row, sweep them on the existing "check Garage Sale" catch-up, and show the shared inbox. [channel-sync-and-inbox.md](channel-sync-and-inbox.md) is that step. A sale queues one delist per remaining live row.

New event names must match `/^[a-z_]{1,30}$/` (`EV` in `web/lib/store.js`). `group_approved`, `sync_due`, and `delist_needed` fit. A new route has to be added to [`web/lib/endpoints.js`](../../web/lib/endpoints.js), because a test checks that list against the real routes.
