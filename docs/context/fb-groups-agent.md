# Agentic Facebook Group discovery and sell drafts

Garry already identifies an item, prices it from comps it actually saw, writes one Facebook Marketplace listing, and stops at `awaiting_approval`. This file is how a later change adds Facebook Groups on top of that, without posting or joining anything the person did not check.

Related: [marketplace routing](marketplace-routing.md). The channel list and the group slate are two results on the same job. Marketplace stays the listing that the existing **Approve & post** button publishes.

## Where this sits on a job

Do the group work inside the existing `created` handler, after identification, beside price research. Report it as results. Do not add a stage between `writing` and `awaiting_approval`, and do not move the stage to `posting` or `live` for a group. Those two stages mean the Marketplace listing.

Post one result per concern. A `result` replaces the key you send and keeps the other keys (`job.results = { ...job.results, ...fields }` in `web/app/api/jobs/[id]/events/route.js`). Send the whole array every time you update it.

```json
{ "type": "result", "item_brief": { } }
{ "type": "result", "group_slate": [ ] }
{ "type": "result", "channels": [ ] }
```

`item_brief` is the input to both the group search and the channel router.

```json
{
  "ship_class": "local_only",
  "ship_reason": "The photo is a box truck. Shipping it is not realistic.",
  "category": "Commercial trucks",
  "buyer_personas": [
    { "id": "moving-companies", "who": "Moving companies", "cares_about": ["payload", "box length", "gas V8", "no CDL"] }
  ],
  "skus": [],
  "area": "Austin, TX",
  "pickup_zip": null
}
```

`ship_class` is `local_only`, `shippable`, or `unknown`.

- `local_only`: a person has to come get it. A box truck, and most furniture that will not go in a parcel. Ring 3 is groups whose region covers the pickup area.
- `shippable`: a compact part the seller can mail. Ring 3 is national trade and enthusiast groups. Local Marketplace still comes first in the channel list.
- `unknown`: ask one question (`type: "question"`, `field: "ship_class"`) and do not pick a ring-3 radius. Keep going on the Marketplace listing with a lower-confidence note. A price hint is not evidence of either class.

`area` copies `job.location` when the person or Garry set it (city or area, max 200). It is not the Austin string baked into `web/app/job/[id]/page.js` ("Listed just now in Austin, TX"). That line is preview copy.

`pickup_zip` is set only after the person answers a question whose `field` is `pickup_zip`: the ZIP they will meet buyers in, five digits. Ask when `ship_class` is `local_only` and `job.location` has no ZIP. Never write a street, unit, phone, or email into the brief, the draft, or the directory. The job is public to anyone with its id, and the Never list in `docs/GARRY.md` already forbids those.

`buyer_personas` are who would buy the item and which facts that person uses to decide. They are not synonyms of the title.

`skus` is for a pile of parts. One entry per incompatible product. `qty` is how many identical units the photo or the person showed. Leave `oem` empty unless it was read off the part or the person said it. A mixed Gateway 2 / Powerwall 3 lot is two SKUs, and later two listings. See [routing](marketplace-routing.md).

Facts in `cares_about` may appear in a draft only when they are in the photo (and the draft says what was visible), in `job.notes`, or in an answer. Otherwise omit them.

## 1. Three rings — never search the raw title alone

Build the queries from `item_brief` after confidence is recorded. Under 60, still build the rings from the best guess, mark the brief `low_confidence: true`, and say so on the slate. The Marketplace question flow in `docs/GARRY.md` is unchanged.

Each ring is a list of search strings, stored on the brief as `rings`:

```json
{
  "1": ["commercial box trucks for sale", "box truck buy sell"],
  "2": ["moving company owners", "general contractors", "hotshot trucking", "mobile detailing business", "food truck builders"],
  "3": "local"
}
```

Ring 3 is the scope flag `local` or `national`, not a third pile of unrelated keywords. It filters rings 1 and 2.

### Ring 1 — category / niche buy-sell

Groups whose subject is buying and selling that kind of thing.

| Item | Ring 1 searches |
| --- | --- |
| Box truck | Commercial box trucks, box truck buy/sell, commercial trucks for sale |
| Tesla Gateway 2 / Neurio parts | Tesla Powerwall parts, Gateway 2 buy/sell, Neurio energy meter parts |

### Ring 2 — the end buyer

Groups of people who use the item in their work or hobby. Derive them from the personas, not from the title words.

| Item | Ring 2 buyers | What that buyer uses to decide | Use it in a draft only if it is known |
| --- | --- | --- | --- |
| Box truck | Moving companies, contractors, hotshot / expedited freight, mobile detailing, food truck builders | Payload, box length, gas V8, no CDL | Yes. If the badge, fuel, or GVWR was not read, the draft does not claim it |
| Tesla Gateway 2 / Neurio | Solar installers, electricians, off-grid DIYers | Exact OEM number, which Powerwall generation it fits | Name Powerwall 2 vs 3 only when the part or the person said so. A warning that the generations are not interchangeable is allowed as a general fact. Saying "fits your Powerwall 3" is not |

### Ring 3 — local or national, from ship class

| `ship_class` | Which groups stay |
| --- | --- |
| `local_only` | Groups whose stated region covers `pickup_zip` when we have it, otherwise `area`. A national truck forum can still be stored and shown lower. It does not take a local group's slot |
| `shippable` | National trade and enthusiast groups. A local buy/sell group is optional and ranked under the national trade groups |
| `unknown` | No radius filter. Do not invent a ZIP to force `local` |

Read the directory (below) before searching Facebook. Reuse a stored group whose `last_checked` is under 30 days. Open it again when the check is older than that, the rules were unreadable, or it was rejected for being quiet (quiet groups wake up).

Searching is reading. Joining a group writes to the person's Facebook. Do not join while searching.

## 2. Vet and score before a draft exists

Open the group. Read the about text, the rules, and the recent posts. Record what you saw and the date. If the rules did not load, `for_sale_allowed` stays unset. Unset is not a yes.

### Eligible, or stored and kept off the slate

A group is ineligible when any of these is true. Keep the record so the next item does not rediscover it blind. Put the reason in `reject_reason`.

- `rules.for_sale_allowed` is not `true` (missing counts as not true).
- `rules.checked_at` is missing or older than 30 days.
- The rules ban commercial or business sellers, and `job.notes` says this post is from a dealer or a shop. A person selling their own used item is not a dealer.
- Fewer than 3 posts in the last 14 days have a buyer comment (a question, a price, or "still available"), or the recent posts are ads, crypto, or engagement bait with no item talk.
- `ship_class` is `local_only` and the group's region does not cover `pickup_zip` or `area`.
- Joining requires answers the job does not contain. Those questions are shown on the slate. They are not filled in with guesses.

Member count is shown to the person and is not part of the score. A 200-person trade group with comments outranks a 50,000-person group that nobody talks in.

### Score, 0 to 100

Only eligible groups get a rank. Implement this as a pure function with a unit test.

| Points | Rule |
| --- | --- |
| 40 | A ring-2 persona matches `buyer_personas`. A ring-1 category match with no persona match is 25. A loose tag overlap is 10. Take the best one match, not the sum |
| 25 | `min(25, posts_with_buyer_comments_14d * 5)` once the gate of 3 is passed |
| 15 | Scope fits: `local_only` and the region covers the pickup area, or `shippable` and the group is national. Otherwise 0 |
| 10 | The rules name a required tag, price, or location format, and the draft can satisfy it with fields the job already has |
| 10 | This account's history on the group: `min(10, sales * 4 + offers * 2 + dms)`. A new group scores 0 here, which is fine |

Sort eligible groups by score, then by `posts_with_buyer_comments_14d`. Take at most 10. If fewer than 5 pass, show those. Do not pad with ineligible groups.

### Post style

| Situation | `post_style` |
| --- | --- |
| Rules require a Marketplace cross-post, or they allow one and the group is generic local buy/sell (ring 1, no strong persona) | `marketplace_crosspost` |
| Rules require a normal discussion post, or the group is a ring-2 trade or hobby group | `native` |
| Rules are silent | Ring 1 generic buy/sell → `marketplace_crosspost`. Ring 2 → `native` |

One group gets one style. A cross-post and a native post in the same group is a double post. Do not draft both.

`marketplace_crosspost` can be posted only after the Marketplace listing is `live` and `listing_url` is a real `facebook.com/marketplace/item/<id>` link. The draft the person sees is the approved listing, plus any tag, price, or city line the rules require, built from the approved fields.

`native` is a discussion post written for that persona. It uses the approved title, price, and condition once the person has approved the Marketplace listing. Before that, use the recommended price and mark the draft `price_source: "recommended"`. After approval, rewrite the slate from the approved words and set `price_source: "approved"`. Never use `price_hint` as the price. Never use a number that is not `results.price.recommended` or `approved_price`.

## 3. Group directory

Two layers. Facts anyone could see on Facebook are shared, so the next item skips a dead group. Join state and outcomes belong to one account, because they describe that person's Facebook.

Ids are the first 32 hex chars of SHA-256 of the canonical group URL: lowercase `https://www.facebook.com/groups/<id-or-slug>` with the query string and trailing slash removed. Store the URL that actually opened as `url` (slugs redirect). The 32-hex id fits `kv` filenames (`[a-z0-9]+`). Account ids are 12 hex chars, so a folder `grp-<accountId>` fits `^[a-z0-9-]+/`.

### Shared facts — versioned public blobs

Prefix `group-facts/<id>/`, written with `saveVersioned` and read with `readLatest` in `web/lib/store.js`. Same pattern as jobs: a new object per update, newest wins. No sale counts and no account id in this object.

```json
{
  "id": "<32 hex>",
  "name": "Austin Box Trucks",
  "url": "https://www.facebook.com/groups/example",
  "region": "Austin, TX",
  "zips": ["78701"],
  "scope": "local",
  "tags": ["box-truck", "commercial-trucks"],
  "personas": ["moving-companies", "contractors"],
  "rings": [1, 2],
  "member_count": 4200,
  "member_count_at": "2026-12-16T18:00:00.000Z",
  "activity": {
    "posts_with_buyer_comments_14d": 7,
    "sampled_at": "2026-12-16T18:00:00.000Z",
    "note": "Sellers asking prices, buyers asking if it is still available."
  },
  "rules": {
    "for_sale_allowed": true,
    "commercial_ok": false,
    "required_format": "Price and city in the first line. Tag FS.",
    "post_style": "native",
    "summary": "For-sale posts are allowed. No dealers. Price and city required.",
    "checked_at": "2026-12-16T18:00:00.000Z"
  },
  "join": { "visibility": "private", "questions": ["What do you haul?"] },
  "last_checked": "2026-12-16T18:00:00.000Z",
  "reject_reason": null
}
```

`zips` are ZIPs the group itself names, or a ZIP the person already agreed to show. Do not geocode a home address into this list.

`scope` is `local` or `national`. `visibility` is `public` or `private`.

### Per account — one mutable record

`kvPut` at `grp-<accountId>/<groupId>.json`. This path is a public blob, like the rest of `web/lib/kv.js`. Counts only. No message text.

```json
{
  "group_id": "<32 hex>",
  "join_status": "none",
  "posts": 0,
  "dms": 0,
  "offers": 0,
  "sales": 0,
  "last_post_at": null,
  "updated_at": "2026-12-16T18:00:00.000Z"
}
```

`join_status` is `none`, `requested`, `joined`, or `removed`. Set `joined` only after the person asked Garry to join and the group page shows them in. Set `requested` when a private group is waiting on an admin. Do not set `joined` because the slate was checked.

### Outcome loop

Update the account record from events the app already understands. Do not guess which group a stranger came from.

| Event | Count |
| --- | --- |
| Garry reports a real group post URL for this `group_id` | `posts` + 1, set `last_post_at` |
| An `inquiry` includes `group_id`, and the thread or the person named that group | `dms` + 1 |
| That same inquiry has a numeric `offer_price` | `offers` + 1 |
| The person says it sold (an `answered` payload, or they say so in chat) and names the group | `sales` + 1 |

`deal_stage` that Garry typed on its own is not a sale. An inquiry with no `group_id` changes no group counter. The next item's score reads these counters, which is how one account gets better at the groups that actually reply.

`inquiry` today stores `id`, `buyer_name`, `message`, `draft_reply`, `status`, and optionally `intent`, `offer_price`, `pickup_time`, `pickup_place`, `deal_stage`. Adding `group_id` is an optional field on that same event. Omit it when the source group is unknown.

## 4. The approval slate

The person sees 5 to 10 eligible groups, or fewer if fewer passed. Checkboxes start unchecked. A checked box is permission to post in that group later. It does not post now, and it does not join now.

Show the slate in two places, both person-only, same data:

- A panel on `/job/[id]`, next to the existing listing panel, for a signed-in owner.
- A token page in the shape of `web/app/approve/item/[token]`, with its own token purpose (do not reuse the item-approve token). Garry sends that URL to the person and does not open it. The safety rule is the same as `approve_url`: only the person presses the button, and the agent never calls the route behind it.

Each row shows:

- Rank and score
- Name, linking to `url`
- Member count, with the date it was read
- Activity in one line, from `posts_with_buyer_comments_14d`
- `rules.summary`
- `post_style`
- Join: public, or private plus the questions
- The draft, in a textarea they can edit (the reply box already works this way)
- A checkbox, default off

The Marketplace **Approve & post** button stays the Marketplace button. Its copy says Garry posts to Facebook Marketplace. Do not also submit groups from that form. Approving the listing counts one item via `takeItem`. Releasing a group for that same job must not call `takeItem` again.

### What the person submits

`POST /api/jobs/<id>/groups/approve` is person-only, same gate as reply approval (`canAct` or a purpose-built token). Body:

```json
{ "groups": [{ "id": "<32 hex>", "text": "the draft they left in the box" }] }
```

Reject ids that are not on the current `group_slate`. Reject a `marketplace_crosspost` row when the job has no `listing_url` yet, and tell the person the Marketplace listing has to be live first. Empty `groups` is a no-op, not an error that posts something.

Store each chosen row as `status: "approved"` and keep the text they submitted. Queue **one** `group_approved` pending item for the first id, with its own `key`, payload `{ "group_id", "text" }`. Leave the other approved rows unsent.

### One group per claim

`docs/GARRY.md` tells Garry to finish a job in a few minutes. `STALL_MINUTES` in `web/lib/store.js` is 10. A run that sleeps for half an hour looks stalled, and a second run can post again.

So a claim posts one group and reports done. It does not sleep. The next approved group is another pending item with another key.

Release the next one only when both are true:

- The previous post for this job has a stored post URL (or a stored failure the person has seen).
- At least 30 minutes have passed since `last_post_at` for this job's group posts.

There is no delayed wake on the site today, and Garry's worker routine stays webhook-only. Do not add a schedule to that routine. Until the site itself can hold a pending item and wake Garry when the 30 minutes are up, v1 releases the next group when the person asks ("post the next group"). Checking five boxes means those five are allowed. It does not mean five posts go out together.

Copy across those drafts is already different (below), so the posts are not identical when they do go out.

### After `group_approved`

Same claim / read / work / done sequence as the other events.

0. If this `group_id` already has a `post_url` on the slate, stop.
1. Open the group. If the approved text is already there, store the URL and stop.
2. `marketplace_crosspost`: use Facebook's cross-post from the live Marketplace listing into that group. `native`: post the approved text as a discussion post.
3. If the group is private and the person is not a member, join only because this group was in the approved payload, then post only if the join succeeds immediately. If the group asks questions, send only answers that are already in the payload text or on the job. If an admin still has to approve the membership, log that, set `join_status: "requested"`, and stop without posting.
4. Report a result that sets this row's `post_url` and `status: "posted"`, and increment the account counter.
5. If Facebook shows a login wall, a checkpoint, a rate limit, or removes the post, stop. Log it. Tell the person. Do not try the next group in the same run.

On `/api/stalled`, a `group_approved` item is handled like `reply_approved`: look first, post only if the approved text is not already in the group.

## 5. Drafts, variation, and hard stops

### Cross-post vs native

Generic local buy/sell groups get the Marketplace listing, cross-posted, once that listing is live. The persona is "someone nearby who buys used stuff." Extra lines are only what the rules require (a tag, the price, the city), taken from the approved listing and `area`.

Niche and trade groups get a native post aimed at that row's persona.

A box-truck post in a contractor group leads with payload, box length, gas V8, and no CDL when those are known, because that is what the persona `cares_about`. A Gateway 2 post in a solar-installer group leads with the OEM number and which generation it fits, and it says Powerwall 2 and Powerwall 3 parts are not interchangeable. It does not say the part fits a generation the item never named.

### Variation

Each native draft differs in the opening sentence and in which known fact comes first. The price, the condition, the OEM number, and every other claim stay the same. Do not swap in a synonym that strengthens a claim ("good" does not become "flawless").

Cross-posts share the Marketplace body. Their only allowed difference is the rule line for that group.

### Hard stops

These extend the Never list. When they ship, they belong in `SHARED.safety` and in `docs/GARRY.md` together, via `sync-garry.mjs`. Until then they still bind the upgrade:

- Drafts only. A group post, a group join, a buyer message, or a payment happens only after a person-only confirm for that action. `approved` confirms the Marketplace listing. `reply_approved` confirms one buyer reply. `group_approved` confirms one group post. Nothing else posts.
- Garry never calls `POST /api/jobs/<id>/approve`, `POST /api/jobs/<id>/groups/approve`, or `POST /api/billing/checkout`.
- Garry never invents a price, a comp, or a listing. The same rule covers the draft: no clean title, no working AC, no "flawless", no "no accidents", no "runs great", unless the person said it or the photo shows it and the sentence says that ("the photo shows the CDL label"). Unknown stays off the draft.
- Confidence under 60: the slate says the identification is a guess.
- No street address, phone, or email in a draft, a group record, or a log.
- No spending. Craigslist, Commercial Truck Trader, TruckPaper, eBay Motors, and any promoted placement stay off until the person confirms that purchase on that site. Garry does not enter a card. The $10 item pack is unrelated and stays on the existing Checkout button.

## Slate row shape

What `group_slate[]` holds so the page can render without joining Facebook itself:

```json
{
  "id": "<32 hex>",
  "name": "Austin Box Trucks",
  "url": "https://www.facebook.com/groups/example",
  "score": 78,
  "ring": 2,
  "persona_id": "contractors",
  "member_count": 4200,
  "activity_line": "7 posts with buyer comments in the last 14 days",
  "rules_summary": "For-sale posts are allowed. No dealers. Price and city in the first line.",
  "post_style": "native",
  "join_visibility": "public",
  "join_questions": [],
  "draft": "Price and city first, then the known truck facts, then pickup.",
  "price_source": "recommended",
  "status": "draft",
  "post_url": null
}
```

`status` moves `draft` → `approved` → `posted` or `failed`. The job stage stays where the Marketplace flow put it. A posted group also becomes one `channel_listings` row (`platform: "facebook_group"`). Metrics, the shared inbox, and taking that post down when the item sells are in [channel-sync-and-inbox.md](channel-sync-and-inbox.md).
