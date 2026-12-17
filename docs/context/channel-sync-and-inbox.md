# Channel listings, check-in, inbox, and sold sync

This file is the life of an item after the drafts in [fb-groups-agent.md](fb-groups-agent.md) and the channel order in [marketplace-routing.md](marketplace-routing.md). It is a build spec. An installed Garry does not read it. Do not paste it into `docs/GARRY.md` until the app stores these rows and a person still has to approve each send.

Today one sell job has one `listing_url`. That field is the Facebook Marketplace link, copied from a `result` in [`web/app/api/jobs/[id]/events/route.js`](../../web/app/api/jobs/[id]/events/route.js) onto the job. The dashboard, batch page, and [`/conversations`](../../web/app/conversations/page.js) all read it. Buyer threads are `job.inquiries[]`. A reply goes out only after `POST /api/jobs/<id>/replies/<inq>/approve` queues `reply_approved`. There is no view counter. The homepage card "See what's working" says that views are not built yet.

Keep `job.listing_url` as a mirror of the `facebook_marketplace` row once that row is `live`, so those pages keep working. Every other place the item is listed is its own row.

## 1. `channel_listings`

Child rows on the job: `job.channel_listings[]`. One row per platform, and one row per Facebook Group. A `result` shallow-merges keys and would wipe the array if Garry sent a partial list. Do not update rows that way. Add an event type `channel_listing` that upserts one row by `id`, the same way `inquiry` upserts one thread by `id`.

`id` is the first 32 hex chars of SHA-256 of `job.id + "|" + platform + "|" + (target_id or "")`. The same listing reported twice updates one row.

```json
{
  "id": "<32 hex>",
  "platform": "facebook_group",
  "target_id": "<group id from the directory, or null>",
  "group_id": "<same as target_id when platform is facebook_group, else null>",
  "listing_url": "https://www.facebook.com/groups/example/posts/1",
  "external_listing_id": "1",
  "status": "live",
  "listed_price": 18000,
  "posted_at": "2026-12-17T18:00:00.000Z",
  "expires_at": null,
  "last_synced_at": "2026-12-17T22:00:00.000Z",
  "sync_error": null,
  "views": null,
  "clicks": null,
  "saves": null,
  "inquiries_count": 2,
  "comments_count": 5,
  "reactions_count": 3,
  "metrics": {
    "views": "unsupported",
    "clicks": "unsupported",
    "saves": "unsupported"
  },
  "captured_at": "2026-12-17T22:00:00.000Z"
}
```

`platform` is one of `facebook_marketplace`, `facebook_group`, `offerup`, `nextdoor`, `privateauto`, `ebay`, `craigslist`. eBay Motors is `platform: "ebay"` and `target_id: "motors"`. A parts listing on ebay.com is `platform: "ebay"` and `target_id: "core"`. Router row ids in the routing spec use those same strings. `ebay_motors` in a channel list is this pair, not a second platform name.

`status` is `draft`, `pending_approval`, `live`, `paused`, `sold`, `delisted`, `expired`, or `delist_needed`.

| Status | When |
| --- | --- |
| `draft` | A channel or group draft exists. Nothing has been submitted on that site |
| `pending_approval` | The person has been asked to confirm this exact row. Garry has not posted it |
| `live` | A real public URL was stored. `external_listing_id` is the id in that URL, or null when the site has none |
| `paused` | The person, or the site, hid it without deleting it. Garry sets this only after seeing that state |
| `sold` | That site shows sold, or the person marked the item sold |
| `delist_needed` | Another row sold, and this live or paused row still needs to come down. See section 4 |
| `delisted` | Garry confirmed it is gone, or the site already showed it gone |
| `expired` | `expires_at` is in the past, or the site says the post expired. Garry does not renew it. Renewal can cost money |

`listed_price` is the price on that listing. It starts as the approved price. A later edit on that site changes it only when Garry read the new number there. It is not a new recommendation.

`job.listing_url` stays the Marketplace item URL. When the `facebook_marketplace` row first gets a `facebook.com/marketplace/item/<id>` link, write that link to both the row and `job.listing_url`, and set the job stage to `live` as `docs/GARRY.md` already requires. Other rows must not overwrite `job.listing_url`.

`expires_at` is the time the site itself shows. Craigslist posts expire. Leave it null when the page has no end time. Do not invent a 7-day or 30-day expiry.

Group posts from `group_approved` create or update the `facebook_group` row (`target_id` and `group_id` are the directory id). `post_url` on the slate and `listing_url` on this row are the same URL.

The job is public to anyone with its id. These rows get the same rule as the rest of the job: no street address, phone, or email. A buyer's display name is already stored on inquiries. Do not add a phone number from OfferUp, Nextdoor, or anywhere else.

Blob writes are public. Do not put a session cookie or a password in `sync_error`. A `sync_error` is a short sentence the person can read ("Facebook asked me to sign in").

## 2. Check-in and analytics

There is no timer today. `docs/GARRY.md` says catching up runs only when the person says "check Garage Sale", and it forbids a scheduled Garry routine because each run spends their usage. During a run, Garry posts an `inquiry` when it sees a new Marketplace message. The homepage still says views are not built.

The upgrade uses that same trigger. It does not add a schedule to the Garage Sale worker.

1. The person says "check Garage Sale". Garry does the pending and stalled steps already in `docs/GARRY.md`. Then it sweeps this account's rows whose status is `live`, `paused`, or `delist_needed`.
2. Later, the site may queue one `sync_due` event per job (its own `key`, webhook wake, no Garry schedule). The work inside `sync_due` is the same sweep for that one job. `sync_due` matches `/^[a-z_]{1,30}$/`.

One claim is one job, and it still has to finish in a few minutes. `STALL_MINUTES` is 10. Do not sleep, and do not walk every account listing inside one claim. If Facebook shows a checkpoint, stop, set `sync_error` on the row you were opening, tell the person, and leave the other rows for the next check.

### What a sweep writes

For each row, open `listing_url`. Read only numbers printed on that page. Then:

- Upsert the row's rollup (`views`, `clicks`, `saves`, `inquiries_count`, `comments_count`, `reactions_count`, `listed_price`, `captured_at`, `last_synced_at`, `metrics`).
- Append one snapshot. Do not append snapshots onto the job. Every job save stores a full new copy under `jobs/<id>/`. A history on the job would copy that history forever. Write the snapshot with `saveVersioned` in [`web/lib/store.js`](../../web/lib/store.js) at `analytics/<listing id>/`. `readLatest` is the newest rollup if you need it. The time series is the older objects under that prefix.

```json
{
  "channel_listing_id": "<32 hex>",
  "job_id": "<job id>",
  "platform": "offerup",
  "views": 40,
  "clicks": null,
  "saves": 3,
  "inquiries_count": 1,
  "comments_count": null,
  "reactions_count": null,
  "price_at_snapshot": 18000,
  "captured_at": "2026-12-17T22:00:00.000Z"
}
```

A missing counter is JSON `null`. It is not `0`. Zero is a number you saw. Write a snapshot even when the numbers match the previous one, so the series shows that you looked. Set `last_synced_at` only after that write.

`inquiries_count` on the rollup is how many `job.inquiries` point at this `channel_listing_id`. It is not a guess from comments. Comments stay in `comments_count`.

### Platform metric honesty

`metrics.views` (and the same for `clicks` and `saves`) is `seen` when this sweep read a number, `unsupported` when this platform does not show that counter, or `hidden` when the platform sometimes shows it and this page did not.

| Platform | Views, clicks, saves | What to store instead |
| --- | --- | --- |
| `facebook_marketplace` | Record each number the listing insights page shows. A counter that is not on the page is `null` and `hidden` | Inquiries Garry actually opened |
| `offerup` | Record views, clicks, and saves the OfferUp listing page shows. Any one that is absent is `null` | Inquiries from that listing |
| `ebay` | Record the view count eBay shows. Record watchers in `saves` only when the page says watchers. Record clicks only when a click count is labeled as clicks | Questions on the listing, as inquiries |
| `privateauto` | Record views, clicks, and saves only when the PrivateAuto dashboard shows those labels | Leads and messages from that listing, as inquiries |
| `facebook_group` | `views` and `clicks` are `null`, `unsupported`. Groups do not give those counters | `comments_count`, `reactions_count` if the post shows reactions, and DMs as inquiries. A reaction is not a click |
| `nextdoor` | `views` and `clicks` are `null`, `unsupported`, unless that For Sale post prints a view or click count. Default is null | Comments, reactions, and DMs. Do not turn comments into views |
| `craigslist` | `views` and `clicks` are `null`, `unsupported`, unless that posting's page prints a count | Replies, as inquiries |

Do not estimate, interpolate, or copy another platform's views onto a group or a Nextdoor post. Do not rank a null as zero. A channel with `metrics.views: "unsupported"` is left out of any "best view rate" sort.

### Item page

On `/job/[id]`, a Channels panel lists each row: platform, group name when there is one, status, `listed_price`, and a link when `listing_url` is set. For each row show views, inquiries, and conversion.

Conversion is `inquiries_count / views`, shown as a percent, only when `views` is a number greater than 0. When `views` is null, the cell says "views unknown" and the conversion cell stays empty. Do not divide by comments.

`sync_error` is shown on that row until a later sweep clears it.

The group directory in [fb-groups-agent.md](fb-groups-agent.md) already scores an account's real `dms`, `offers`, and `sales`. This sweep feeds those counters from inquiries that carry `group_id`. It does not feed views into that score. The router may prefer a Marketplace, OfferUp, eBay, or PrivateAuto row with a real view count over another row of those same platforms. It must not prefer them over a Group or Nextdoor row by treating null views as zero.

## 3. One inbox

[`/conversations`](../../web/app/conversations/page.js) already lists every `job.inquiries` entry and sends a reply only from **Approve & send**, which calls the person-only reply route. Generalize that list. Do not build a second inbox per platform.

An `inquiry` event gains two fields, both required once this ships:

- `channel_listing_id`
- `platform`

Plus the fields it already stores: `id`, `buyer_name`, `message`, `draft_reply`, `status` (`new` or `drafted` on the way in), and optionally `intent`, `offer_price`, `pickup_time`, `pickup_place`, `deal_stage`. Add `external_thread_id` when the site has a stable thread id. The inquiry `id` is the first 32 hex chars of SHA-256 of `platform + "|" + external_thread_id`, so the next sweep updates the thread instead of inserting a copy. When the site has no thread id, hash `platform + "|" + channel_listing_id + "|" + buyer_name + "|" + message`.

The conversations page shows a platform badge and that row's `listing_url` next to the title. Offer price, pickup time, and pickup place stay the badges already on that page. A question the buyer asked is `intent` or stays in `message`. The draft answers only what they asked, at the approved price or a number the buyer offered. It does not invent a counteroffer. The "recommended next step" on that page may suggest a counter. The draft does not send that counter until the person leaves it in the box and presses **Approve & send**.

`reply_approved` payload stays `{ inquiry_id, text }` and adds `platform` and `channel_listing_id` so Garry opens the right thread. The send rule does not change. If `status` is not `sending`, stop. Send `payload.text` with nothing added. Then post `inquiry_sent`.

There is no auto-reply setting on an account today. Every reply waits for that person's approval of that draft. Do not add a rule that sends by itself. A later opt-in, if someone builds it, has to be a value the person saved on their own account, naming the reply shapes they wrote, and it still has to be off unless they turned it on. Until that setting exists, Garry does not treat a repeated buyer question as pre-approved.

Accepting an offer is a reply. It needs the same button. Seeing `offer_price` does not set the row to `sold` and does not delist anything.

## 4. Sold on one channel, down on the others

A sale is either:

- The person marks the item sold in the app, on a person-only route (the same kind of gate as approve: session or a one-item token). Garry does not call that route.
- A sweep reads a sold state on one live row. Garry reports `channel_listing` with `status: "sold"` for that row only.

On the transition into `sold`, the server queues the other rows. Garry does not fan out inside the sweep. For every other row on that job whose status is `live` or `paused`, the server sets `delist_needed` and queues one `delist_needed` event, with its own `key`. Payload:

```json
{ "channel_listing_id": "<32 hex>", "action": "mark_sold" }
```

`action` is `mark_sold` when that site has a sold flag, and `delist` when the only way to stop buyers is to remove the post. The server picks from the platform, not from Garry's guess in the moment. Craigslist and a Facebook Group native post use `delist`. Marketplace, OfferUp, eBay, Nextdoor, and PrivateAuto use `mark_sold` when the sweep can see that control, and `delist` when it cannot.

`delist_needed` is one listing per claim. Garry opens that listing. If it is already gone or already sold, set the row to `delisted` or `sold`, clear `sync_error`, and report done. If it is still up, perform that one action, store the new status, and stop. If the site asks for a fee, a card, or a promoted renewal, stop, set `sync_error`, and tell the person. Do not pay and do not renew.

The job stage stays `live` when Marketplace was the listing that went up. Record the sale on the job as `sold_at` (ISO time) and `sold_on` (the `channel_listing_id` that sold). Do not move the stage back to `awaiting_approval`. A bot still cannot set `posting` or `live` before `approved_at`.

Inquiries that arrive after `sold_at` are still ingested and still drafted. The draft may say the item sold, and only the person approves that send. A `delist_needed` row is not a reason to message the buyer automatically.

## Build order

This follows the directory and the slate. It does not replace them.

1. Upsert `channel_listing` and mirror Marketplace into `job.listing_url`. Unit-test the id and the rule that a group row cannot replace `listing_url`.
2. Show the Channels panel with nulls as "unknown", before any scrape.
3. On "check Garage Sale", sweep live rows and write `analytics/<id>/` snapshots. Cover the honesty table with a test that a group snapshot keeps `views` and `clicks` null.
4. Tag inquiries with `channel_listing_id` and show the platform on `/conversations`. The reply route stays person-only.
5. Person-only mark-sold, and the server queue of one `delist_needed` per remaining live row.

New event names have to match `/^[a-z_]{1,30}$/` and, when a route is added, [`web/lib/endpoints.js`](../../web/lib/endpoints.js).
