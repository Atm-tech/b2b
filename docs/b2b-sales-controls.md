# B2B sales team and stock controls

Temporary local accounts: `s1`, `s2`, `s3`, `s4` and master `SM` (`sm` internally).
All use the owner-requested temporary password `1234`. They use the B2B Sales
role and B2B database, independently of Genesis Backup. These accounts were
created in the local authentication database; production accounts have not been
provisioned by this change. No production deployment was requested.

Keep these user IDs and usernames when assigning real salesperson names later.
Changing display names must not change ownership or rewrite history. The scope
uses user IDs, never name matches. Individual accounts receive their own sales,
payments and ledger records; SM receives the managed team. Shared customers,
product catalogue and available stock support normal order booking. Detailed
role assignments, customer beats and geographic mapping remain future work.

## Stock lifecycle

- Adding a product through the managed sales catalogue first obtains a durable
  PostgreSQL cart hold. Quantity changes and removals synchronize the hold.
- Available stock is physical available inventory minus open booked sales and
  unexpired draft holds. A cart can replace its own held quantity without
  counting that hold twice. Other carts see the remaining quantity.
- Reservation changes, checkout, amendments and outbound consumption serialize
  through a common transaction advisory lock. Final booking rechecks the exact
  held products and quantities, changes the hold to Booked in the same
  transaction, and uses the saved SO as the continuing stock commitment.
- Dispatch follows the existing physical inventory consumption workflow. The
  open-order commitment then stops counting, preventing a double deduction.
- Clear cart releases its hold. Cancelled SOs stop counting as commitments.
  Decreasing an approved SO quantity makes that difference available again.
- Draft holds expire after 30 minutes. Foreground carts renew them every minute.
  Expired holds are excluded from availability and must be reacquired before
  checkout. Closing a tab retains the hold until expiry so the user can resume.
- Availability in the managed catalogue refreshes every five seconds. The
  database check, not the displayed count, is authoritative.

## SM approvals and notifications

The product popup includes Ask SM for stock approval and Book mode (notify when
available). A stock approval is bound to the requester, cart reference and exact
warehouse/product/quantity combination. A salesperson cannot replace it with a
client-side probationary-sale flag. SM may approve additional stock; any physical
shortage remains explicitly recorded by the existing probationary-sales process.
Approval does not manufacture physical stock.

SO updates open directly without SM approval. Existing pending or approved amendment
requests are cancelled at startup with an explanatory note; prior history is retained. Existing packing, dispatch and closed-order
restrictions still apply. SM can open and govern the managed team's eligible SOs.
SM is not an Admin and cannot govern unrelated legacy sales accounts.

The Sales approvals panel shows requests, decisions and live cart holds.
Server-side events retain actor ID, username, timestamp and request/cart payloads;
existing SO history records amendments with the acting account. In-app
notifications poll every ten seconds while visible. Stock watches report when
the requested quantity becomes available. Notifications do not reserve stock;
booking still requires a successful reservation.

## Retailer application preparation

The reservation and approval logic is independent of the catalogue UI and can be
reused by an authenticated retailer app later. A retailer app, retailer access
policies, beats and geography have not been built or released in this change.

## Validation

Builds and the standard tests run locally. The sales-control integration test
requires an explicit localhost database whose name includes `_test`:

```powershell
$env:SALES_CONTROLS_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55440/sales_controls_test'
npx.cmd tsx --test apps/api/test/sales-controls.test.ts
```

The integration test uses fixture tables in that dedicated test database. It
checks competing reservations, ownership, stale versions, expiry, exact approval
quantities, single-use approval and rollback. Additional isolated API/browser
checks exercised checkout conversion, individual/team scope, SM amendment,
cancellation release, stock watches, mobile product addition and Clear cart.
No test business records were inserted into the working B2B or Genesis data.

## Separate Analytics workspace

Home is a feature catalogue. Analytics opens a dedicated workspace and independently fetches both comparison periods from the B2B database, without changing the operational order list. Day compares the reference day to the preceding day. Week starts Monday and compares week-to-date with the same elapsed portion of the preceding week. Month compares month-to-date with the corresponding previous-month portion, capped at a shorter month end. Current-day comparisons stop at the live server timestamp; historical references include the selected full day. Boundaries are IST and SQL uses an inclusive start and exclusive end.

SM can filter the managed team; individual salesperson analytics remain scoped by authenticated user ID. Comparison cards show current, previous, difference and percent change for booked value, quantity and distinct SOs. A zero previous baseline displays New rather than infinity. Cancelled sales are excluded from these totals. The existing salesperson, status and daily charts show the current comparison period.

## SM special-price product pushes

SM has a Special Prices workspace in the Home feature catalogue. Publish a product, campaign title, fixed special unit rate, expiry in IST and an audience (all managed salespeople or selected accounts). Salespeople receive an in-app notification and see assigned products in the separate Special Prices sales-catalogue category. The catalogue refreshes promotions every 15 seconds and the notification inbox every 10 seconds while visible.

The chosen special rate fills both sale and CD/TOD net rates and is read-only in the product popup. Existing GST treatment applies; no extra CD/TOD discount is accepted for a promotion. Checkout validates the exact promotion ID, SKU, assigned account, expiry, active state and rate on the server within the booking transaction. A stopped or expired offer cannot be used for a new booking, even from a stale cart. Already booked documents retain their recorded price. Promotion ID, campaign title and approved rate are recorded in the SO note; publish/stop events retain actor and server timestamp. Promotions do not reserve inventory on publication and do not bypass reservation or stock approvals.

Targeting, expiry, stop, non-SM rejection, additional-discount rejection and tampered-rate rejection were tested against isolated localhost PostgreSQL. An isolated API booking verified final SO value and promotion attribution. Mobile browser checks exercised SM publication/stop and salesperson category/rate selection without inserting test business records in working databases.

## Sales ownership and pending-status visibility

S1-S4 receive only their own sales orders, sales analytics, collections/ledger and pending requests. SM receives the managed team and can filter each salesperson. Both snapshot and direct analytics/status API queries enforce authenticated user-ID ownership; another salesperson ID in a URL is rejected. Shared product/stock/customer data continues to support booking.

The Pending & Status workspace reads all recorded team orders rather than the current analytics/snapshot period, so an old unpaid or undelivered SO remains visible. It groups multi-product SOs once, shows delivery/collection status, uses the canonical cart ledger when present, and reports pending approvals and live cart counts. SM sees a salesperson breakdown; individuals do not receive other members in their report. The page provides all-pending, delivery-pending, collection-pending, delivered/closed, cancelled and all-order filters.

An isolated PostgreSQL fixture with same-named salespeople, old pending orders and overlapping cart/line ledger records verified ownership and correct balance/counting. Local mobile checks covered SM and all four Sales logins. Direct cross-user analytics/status requests were rejected. No production deployment or business-data mutation was performed.


## Strict stock cutover

`STOCK_STRICT_MODE=true` disables shortage approval overrides in cart reservation, booking and SO amendment. Previously approved shortage requests cannot bypass the current quantity check. Watch-availability remains available. SO updates do not require amendment approval. The mode is returned by `/sales-controls/policy` and shown in Sales approvals. Default remains false for a deliberate cutover after counted inventory and historical pending records are reconciled. This preparation does not turn it on in production.

## Shared sales login stock controls

The legacy `s` login uses the same durable reservation and shortage-approval policy as named salespeople. It must book through a matching, unexpired reserved cart; a direct single-line request or a supplied probationary-sale flag cannot bypass that check. Additional quantities on its SO updates cannot exceed available stock. Ordinary eligible edits do not require SM amendment approval. Its existing menus and historical record visibility are retained; `s` does not become an SM or a managed-team identity.

## Home stock approvals and purchase follow-up

Stock-controlled sales accounts and SM have a paged Home desk. Each request keeps its exact quantities, original availability/shortage and a sanitized booking draft. SM decisions produce a persistent in-app notification and a best-effort push to subscribed devices after the decision commits. Proceed to book restores the approved cart for explicit review; it does not submit an order. An unrelated current draft is backed up locally and unrelated advances are cleared.

Salespeople can send a manual reminder at most once every five minutes. SM can pause reminders for an hour with a follow-up note. Approval enables the normal reserved checkout; an outstanding purchase follow-up remains active after approval/booking until SM closes it with a note. Closing/reopening that follow-up does not receive goods or change stock. Cancelled/declined requests stop reminders. Booking and dispatch keep their existing stock guards.

## Home urgency and purchasing demand
Pending queue workload uses green at 0?4, yellow at 5?9 and red at 10+. Visible labels accompany the colors, which update with refreshed counts. Money, catalogue size and available stock are not treated as pending work.
Purchaser accounts (including `p`) have a Demand module in Home, the role menu and bottom navigation. This reads the same stock requests, ten at a time, including pending SM approvals and approved/booked purchase follow-ups. Article, MRP, warehouse and requested/short quantity remain separate. It does not grant SM decisions, restore somebody else's sales cart, receive stock or automatically create a supplier PO.

## Scanned warehouse work and module home
A repeat scan opens the current work page again even if its App workflow channel was already selected. Navigating to another module clears the scanned bill scope. Dispatch / Receipts home closes the job page, returns to the module queue and refreshes without a browser reload. Refresh status / Refresh queue keeps editable work.
Warehouse receipt quantities, MRP checks, dispatch weight, uploaded proof references and summary drafts are saved per account and Old/New warehouse workspace on this device. Drafts resume only against the same saved job revision, retain other bills when a QR narrows the queue, and are capped at 200 entries per bucket. Returning home is not a physical confirmation, a workflow takeover, or a stock mutation. Browser file inputs themselves cannot be restored; uploaded proof references can.

## Shared-sales warehouse visibility and focused QR reads
Warehouse visibility derives the allowed sales IDs from the same stock-controlled account predicate as booking, including shared `s` and named sales accounts. Product SKU prefixes and mentions of WhatsApp in a note do not determine order origin. The authorised warehouse scope still applies before origin filtering.
Old bill QR work reads `/bill-qr/work` for the selected bill and its complete related delivery route. It does not expand the browser's queue date range to all history. Missing authorised bill data produces an explicit error instead of navigating to an empty action view. Bill work refreshes when the underlying loaded snapshot changes; the ordinary queue and its filters remain separate.

## Guided warehouse picking
The warehouse SO work page shows one article at a time: scan adds one piece, a manually entered total supports cases/bulk counts, and ?Confirm Pick & Next? confirms that article is physically staged before advancing. Article name and MRP lead the page; bill values and printing stay in collapsed details after the counts are complete. Bay numbering is deferred.
Progress is saved on the server by bill and staff ID, with optimistic versions and idempotent request IDs. Same-ID devices resume the saved counts; another warehouse staff member cannot overwrite the current picker. Admin reassignment requires a reason and keeps the counts. Changing bill lines invalidates old progress. Same-barcode/different-MRP lines remain separate and need explicit MRP confirmation before staging.
Holding a camera barcode in view counts once; remove it from view before presenting the next piece. Incorrect barcodes and quantities beyond the bill are rejected. Camera frames remain local. Picking progress and bay confirmations do not move inventory. Once a picking session exists, the Ready / docket guards require every article to be staged before continuing through the existing physical stock workflow. New picking also requires the existing New job claim. No goods are posted just by opening or scanning the work page.
