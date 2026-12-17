# Free-first multi-marketplace routing

Garry lists an item on Facebook Marketplace today, and only after the person approves that listing. This file is the order a later change uses when it offers more places. The group slate is specified in [fb-groups-agent.md](fb-groups-agent.md). After a row is actually live, [channel-sync-and-inbox.md](channel-sync-and-inbox.md) is the tracker, the check-in, the inbox, and the sold sync. All three read `results.item_brief`. Platform strings here match `channel_listings[].platform`.

Post the order as a `channels` result during `researching` or `writing`. The page shows it. Nothing in the list is contacted, posted, or paid for until the person confirms that one channel. Marketplace keeps using the existing `approved` event. Every other channel needs its own person-only confirm, the same shape as `group_approved`.

`web/lib/agent.js` tells agents Garage Sale is not a fit for marketplaces other than Facebook. [`web/lib/docs.js`](../../web/lib/docs.js) says posting works on Facebook Marketplace only. Those sentences stay until a channel besides Marketplace is actually implemented. This file does not make them false.

## How a channel is chosen

A pure function of `item_brief.ship_class`, `item_brief.category`, and `item_brief.skus`. No network. Unit-test the table.

Each row:

| Field | Meaning |
| --- | --- |
| `id` | Stable string, `[a-z0-9_]+` |
| `rank` | 1 is the first place to offer |
| `fee_status` | `free`, `free_to_list`, or `paid` |
| `fee_note` | Plain words. A paid row with no price read off that site says `Paid. Amount not checked.` Do not invent a dollar figure |
| `action` | `live` only for Marketplace after the current flow posts it. Everything else starts as `draft` |
| `for_sale_allowed` | `true`, `false`, or `null` when the rules were not opened. `false` is shown and cannot be approved |
| `why` | One line tied to this item's ship class |

Free rows come first, in the rank order below. Paid rows are listed after them, visually marked paid, checkbox off, and they do not share a confirm button with a free channel. Confirming a paid channel is a separate step that names the fee. Garry still does not pay it. The person pays on that site if they choose to.

`free` means no listing fee. `free_to_list` means creating the listing does not cost money, and a sale can still owe a fee. Say that in `fee_note`. Do not invent the percent. If the current fee is needed on screen, read it from that site and quote it, or leave the amount unchecked.

The $10 / 100 items pack in `web/lib/pack.js` is Garage Sale's own charge. It is not a field on these rows.

## Heavy local items

`ship_class: local_only`, category like a box truck, trailer, or other vehicle the seller will not ship.

This is the free truck lineup. A row is `free` or `free_to_list` only while the condition in the fee column is true. When the condition fails, that row moves to the paid band or drops off. Garry still does not pay.

| Rank | Channel id | Fee |
| --- | --- | --- |
| 1 | `facebook_marketplace` | `$0`. This is the live path. `approved` posts it |
| 2 | `facebook_group` | `$0`. One group per `group_approved`. Each group is its own `channel_listings` row |
| 3 | `offerup` | `$0` for 1 Cars & Trucks listing in the current calendar month on this account. Count rows with `platform: "offerup"`, a vehicle `item_brief`, and `posted_at` in that month, status other than `draft`. A second vehicle that month is not offered as free. Do not invent OfferUp's price for it |
| 4 | `nextdoor` | `$0` in For Sale & Free. A promoted Nextdoor placement is a separate paid confirm |
| 5 | `privateauto` | `$0` to list, and the listing feeds AutoTempest. `free_to_list`: `$75` only if the sale closes through PrivateAuto Secure Checkout. Garry does not start Secure Checkout |
| 6 | `ebay` with `target_id: "motors"` | `$0` only while all three are true: the clock is before 1:59 AM America/Chicago on 1 January 2027, the job has at least 20 photos, and the vehicle is eligible for eBay Cars & Trucks. Otherwise the listing fee is `$79` and the row is `paid` |

`MAX_IMAGES` in [`web/lib/newJob.js`](../../web/lib/newJob.js) is 10. A job cannot store 20 photos until that cap is raised. Until then the eBay Motors row stays `paid` at `$79`, and `why` says the $0 promo needs 20 photos. Do not label it free on a 10-photo item. After 1:59 AM CT on 1 January 2027 the promo is over. The row is `$79` even when 20 photos exist. Re-read eBay's fee page before quoting `$79` past that date. If the page disagrees, the page wins, and this table gets a docs change.

Then, paid, never purchased by Garry, each with its own confirm:

| Channel | Fee label |
| --- | --- |
| Craigslist | `$5 per post` |
| Commercial Truck Trader | `paid`. Use the price on their pricing page if you opened it, otherwise `Paid. Amount not checked.` |
| TruckPaper | same as Commercial Truck Trader |
| eBay Motors, when rank 6's $0 conditions are not met | `$79`, or the live fee if you opened eBay's price page after the promo |

Local groups for this class follow ring 3 in the groups spec: radius from `pickup_zip` or `area`, not a national search alone. The parts table below does not use PrivateAuto, Nextdoor For Sale, or the eBay Motors promo. Those are vehicle channels. A shippable part on ebay.com stays `platform: "ebay"`, `target_id: "core"`.

## Shippable OEM parts

`ship_class: shippable`, category like Tesla Powerwall Gateway 2 or Neurio parts.

Split before routing. `item_brief.skus` has one entry per incompatible product. A Gateway 2 / Neurio part and a Powerwall 3 part are two listings. They are not one lot with a note. Quantity on a listing is the `qty` of identical SKUs the person actually has. Do not invent a quantity, and do not combine SKUs that do not interchange.

Powerwall 2 and Powerwall 3 hardware is not interchangeable. A draft may say that. It may name a generation only when that SKU's `compatible_with` came from the part or the person.

Offer the free rows in this order, once per SKU:

| Rank | Channel | Fee |
| --- | --- | --- |
| 1 | Facebook Marketplace | `free`. One listing per SKU, same `approved` flow as any other item. A second SKU is a second job, and it counts as its own item when approved |
| 2 | `ebay`, `target_id: "core"`, multi-quantity, one listing per SKU | `free_to_list`. Say that a final value fee applies if it sells. Do not invent the percent. This is not the eBay Motors vehicle promo |
| 3 | Niche Facebook Groups from the slate (solar installers, electricians, off-grid) | `free` |
| 4 | OfferUp | `free` to list |
| 5 | Niche classifieds that allow for-sale posts | `free`, and only after the rules were read this time |

Paid, after those, separate confirm:

| Channel | Fee label |
| --- | --- |
| Craigslist, section `materials` or `business` | `$5 per post`. Name the section in `why` |

eBay Motors, TruckPaper, and Commercial Truck Trader are not in this list. They are for the heavy-local table.

### Communities that ban for-sale posts

These stay on the channel list with `for_sale_allowed: false` so a later session does not "try Reddit" and land in the wrong one. They are never drafted and never approved.

| Community | For-sale posts |
| --- | --- |
| `r/solar` | No |
| `r/SolarDIY` | No |

Candidates, still opened and checked on the day of the draft. Rules change. A stored `for_sale_allowed: true` older than 30 days is stale and drops back to `null`.

| Community | Treat as |
| --- | --- |
| `r/SolarClassifieds` | Possible free classified, if the current rules allow this kind of part |
| DIY Solar Forum | Possible free classified, in whatever for-sale area the forum actually has |

A ban is the same gate as a Facebook Group: no draft, directory row kept, `reject_reason` set.

## What the result looks like

The ranks below follow the heavy-local table: Marketplace first, Craigslist as the first always-paid row after the six free truck rows. A parts item uses the shippable table instead, and its Craigslist row names section `materials` or `business`. `id` is the `platform` string. eBay Motors adds `"target_id": "motors"` on the `channel_listings` row, not in this id.

```json
{
  "type": "result",
  "channels": [
    {
      "id": "facebook_marketplace",
      "name": "Facebook Marketplace",
      "rank": 1,
      "fee_status": "free",
      "fee_note": "$0 to list",
      "action": "draft",
      "for_sale_allowed": true,
      "why": "Local pickup. Marketplace is the listing Garry can already post after approval."
    },
    {
      "id": "craigslist",
      "name": "Craigslist",
      "rank": 7,
      "fee_status": "paid",
      "fee_note": "$5 per post",
      "action": "draft",
      "for_sale_allowed": true,
      "why": "Paid. Shown after the free truck sites. Not purchased."
    }
  ]
}
```

`action` becomes `live` only when that channel has a `channel_listings` row whose status is `live` and whose `listing_url` is a real public URL. Marketplace still copies that URL to `job.listing_url`. A draft the person has not confirmed stays `draft`. The fields on the row, the check-in, and the sold sync are in [channel-sync-and-inbox.md](channel-sync-and-inbox.md).

## Guardrails shared with the group slate

- The person confirms a channel by name. A slate of groups does not approve OfferUp, eBay, or Craigslist.
- Paid rows never ride along with a free confirm.
- Garry does not create an account on another site, enter a card, or turn on a promotion.
- Prices and compatibility claims follow the group-draft rules: approved price or recommended price, OEM text only from the item or the person, unknown left unknown.
- Comps stay what `docs/GARRY.md` already requires. A channel row is not a comp. An asking price on OfferUp does not become `results.price` unless it was reported as a comp with a URL, and fewer than 3 local Marketplace comps is still the rule for widening the price search.
