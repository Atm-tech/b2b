# Old and New operational workspaces

Old remains the default on login and reload. Existing operational records and business rules continue there. New has its own PostgreSQL records per warehouse; it does not copy or update Old inventory, orders, bills or payments. Staff logins and warehouse assignments are shared. Existing unassigned warehouse access is preserved; explicit assignments limit the New warehouse selector and API.

## Switching and drafts

The switch appears above the operational app. In either direction choose **Save as draft and switch**, **Discard unfinished work and switch**, or **Stay here**. New opens on an empty Overview editor each time; an existing New draft is resumed only by clicking **Resume saved draft**. Switching never submits an order, bill, receipt or payment.

Old forms remain mounted while hidden, preserving their current in-memory work. Saving also records the main app forms, existing catalog draft storage and visible form fields locally and in the user's draft record. Main forms and catalog drafts hydrate through their normal state/storage; other field values are available under **Saved draft details** for recovery after a reload. Unknown legacy controls are never replayed automatically, because some status selectors immediately post a transaction. Passwords and file contents are excluded. A selected, unuploaded file prevents a save-and-switch: upload it first, stay, or explicitly discard. Saving failures leave the current workspace open. Discard resets unfinished forms and catalog drafts; it never deletes posted transactions. Sales cart holds are released when leaving Old and renewed when returning. Switching is blocked while a tracked mutation is posting.

New keeps separate draft editors for each module. Change warehouses with an empty editor, or save the New draft by switching out first. Drafts are private to the user and version. Staff payment submissions and shortage reports are not treated as verified financial events.

## New go-live sequence

1. Open **Catalog** and import article variants, or add individual variants. The unique identity is exact text barcode plus numeric MRP. Multiple MRPs for one barcode are allowed. A duplicate identity rejects the entire catalog batch.
2. Open **Stock**, select the cutoff and closing-stock basis, and import or enter opening quantities. With **Physical warehouse count**, already dispatched goods are already excluded. With **ERP balance including unbilled dispatch**, enter `unbilledQuantity` to subtract those goods once. Opening can be posted only once and before any New order or stock movement. A zero opening is allowed.
3. Keep pre-cutoff Old orders and unbilled dispatch billing in Old. Do not recreate an already-dispatched Old order as a New dispatch. Opening New stock is an independently reconciled balance, not a live synchronization with Old. If both workspaces operate on the same physical goods, a warehouse/business cutover is required to avoid counting the same stock twice.

The closing-stock workbook columns `ARTICLE NAME`, `BARCODE`, `MRP`, `PUR RATE`, `CLOS QTY` are recognized. For catalog import, an optional `sellingRate` overrides the purchase-plus-3% starting rate. Stock import also accepts `quantity` or `closingQuantity`; its optional `unbilledQuantity` defaults to zero. Imports are reviewed before posting. Preserve barcodes as text in source spreadsheets to retain leading zeros. Purchase rates retain their original decimal precision; the advisory +3% reference rounds upward to two decimal places. The catalog shows MRP, on-hand/available quantities, purchase rate, reference, selling rate and per-unit spread. Sales drafts prefill the selected variant's rate and show unit/percentage/line spread as the entered rate changes. There is no purchase-price or +3% blocker.

## Local C21 closing initialization

Run `npm run dev:stock-local` to use the local PostgreSQL database and open `http://localhost:5173`, then choose **New → C21**. The ordinary `.env` files are also linked to a remote database; this dedicated runner overrides the database target and disables external messaging/storage credentials. It does not edit those environment files.

`scripts/initialize-local-closing.ts --file <closing.xlsx>` stages a copy and validated dataset under `.local/stock-v2-intake/<sha256>/`. With `--warehouse C21 --apply`, it initializes only that warehouse in one transaction. It refuses remote database targets and refuses replacing an existing different opening or operational transactions. Repeating the same source is a no-op. A before-state backup and source provenance are retained. `STOCK_LOCAL_DATABASE_URL`, if supplied, must point to localhost. The Excel file itself is never edited.

Initialization summaries and exact source quantities are retained in the local intake archive. The original closing workbook, warehouse balances and source financial values are not committed to Git. Distinct MRPs for the same barcode remain separate entries.

## New operational rules

- The B2B salesman catalog shows ten articles per page, with stocked articles first and out-of-stock articles further down and still searchable. It does not change the public retailer storefront or WhatsApp catalog pricing.
- Sales orders commit available stock. Quantities above available stock require a purchase request to the exact `sm` login. With 100 available and 1,000 wanted, the server records a 900-unit request and the cart remains at 100 while pending or declined. Approval puts 1,000 into that matching cart line. An approval is specific to the requesting user, warehouse, cart, line, variant and total quantity, and is consumed once when booking. Other cart lines are retained.
- Approved orders may have demand awaiting stock; this is shown separately and available stock is clamped at zero. Approval never adds physical stock or permits a dispatch beyond physical stock. New orders cannot reuse an approval or bypass aggregate quantity checks. If available stock changes before booking, the server revalidates; the salesman can resubmit for the updated shortage.
- SM has a purchase-request inbox in New and a pending-request count on the New switch while working in Old. Purchasers see approved/used requests and can link POs to them. Linked POs cannot exceed the approved procurement quantity in aggregate; creating the PO still does not receive stock.
- Discarding an active New cart cancels its unused requests. Booking only the stocked quantity cancels pending/unused requests for that cart; saving a draft keeps its requests available for later resume.
- Purchase orders record intended quantities and rates without increasing stock.
- Actual dispatch deducts stock, releases the matching reservation and leaves any undispatched quantity pending. Pending quantities can be cancelled separately.
- Receipts post actual received quantity and purchase rate. A changed MRP uses or creates the matching barcode/MRP variant. Original PO quantities and agreed rates remain visible.
- ERP receipts can be loaded from Excel or CSV against a selected PO. Use **Download ERP template** for `lineId`, `barcode`, `mrp`, `quantity`, `rate`. `lineId` is required when the same barcode occurs on multiple PO lines. A unique document reference and transaction revision prevent repeated imports or stale posting. The physical confirmation checkbox is required in the UI. A receipt may include a supplier invoice, or remain unbilled until Accounts bills it.
- Bills select confirmed, unbilled movements. Each partial dispatch can have its own bill. A movement cannot be billed twice, and billing never changes stock. Rates are entered before GST; order-line GST is included in bills and credits. These are operational bill records, not a replacement for ERP statutory invoice generation.
- Verified payments are applied to their linked order. Excess over net billed value stays as an advance for later bills on that order. Staff submissions need Accounts verification. Accounts records refunds, bounded by the order's available advance/credit.
- Physical returns reference billed movements, adjust actual stock and create the corresponding credit. Purchase returns cannot consume reserved stock.
- A post-dispatch shortage is reported separately, then approved or rejected by Accounts or warehouse management with a note. An approved shortage creates a credit once its original movement is billed; it never adds phantom stock. Shortages and returns cannot together exceed the original dispatched quantity. Pending balances before dispatch remain on the original SO and can be dispatched later.
- Ledger and reports read only New records. Reports include stock movements and an actor/time/action audit trail.

## Access and storage

Every mutation is checked for role, warehouse access and current revision. A PostgreSQL row lock serializes changes within a warehouse. Salespeople see their own orders, SM sees sales orders, and collection agents see explicitly assigned sales orders. Warehouse and Accounts roles have their operational review permissions. Shared authentication, administration, WhatsApp, Genesis and owner dashboards retain their existing workflows; the New workspace implements the stock/order/receipt/dispatch/billing/payment/return/shortage/ledger/report flow independently.

New tables are created additively at API startup: `stock_v2_workspaces` and `stock_v2_drafts`. No Old record migration or live stock import is performed by this change. The warehouse state is stored as an auditable JSON document with an incrementing revision. Archive/partition this storage before extending it to very large transaction volumes.

## Verification

`apps/api/test/stock-v2.test.ts` covers stock/MRP identity, opening reconciliation, aggregate overselling, partial dispatch, split billing, GST, advances, receipts, repeated documents, returns, verified shortages, bulk imports, API permissions and stale revisions.

`apps/api/test/stock-v2-postgres.test.ts` uses a temporary schema on an explicitly configured local `STOCK_V2_TEST_DATABASE_URL` to exercise actual row locks, rollback, warehouse isolation and draft isolation. It drops only its generated test schema.

`apps/web/test/version-workspace.test.mjs` mounts the React workspace to exercise both switch directions, failed saves, module drafts, explicit resume, fresh New editors and discard behavior.


## Named staff and first login

The 8 December 2026 roster adds `amar`, `ashish`, `deepak`, `deepesh`, `gaurav`, `kalpana`, `pradeep`, `pramod`, `ravi`, `sachin`, `seema`, `shubham` and `sudhir`, with the provided full names and contact numbers. Sales staff remain supervised by the existing `sm` login. `s1` through `s4` are deactivated and their sessions removed; their user IDs and historical transactions remain intact.

Each new login starts with `1234` and must choose a personal password of 8?128 characters before opening operational APIs. New passwords are salted and hashed and are case-sensitive. The roster is applied once per database in a transaction at API startup, recorded in `settings`; later restarts do not reset passwords. A matching first-name/phone account, or an unambiguous existing phone account, is renamed while retaining its user ID. The roster supplies its new roles; operational username assignments are updated. Other conflicting first-name/contact identities abort the migration instead of silently changing a different person. Existing warehouse scopes are retained; newly created staff follow the existing unassigned-warehouse access policy.

Role mapping uses the app's existing permissions: SALESMAN ? Sales; ACCOUNT ? Accounts; WAREHOUSE ? Warehouse Manager; LODING ? In Delivery + Out Delivery; DRIVER ? Delivery; del+collection ? Out Delivery + Collection Agent; ADMIN ? Admin.

## Exclusive warehouse jobs in New

In Dispatch, Receipts and Returns, select the SO/PO or original movement and choose **Start work**. One staff member owns that order's warehouse work at a time. Other staff can handle different jobs. A refresh requires **Continue my work** before posting. Partial receipt/dispatch retains the claim; completing the order or posting a return releases it. **Release job** hands unfinished work back to the queue without discarding posted transactions. Claims survive navigation and API restarts.

Admin can take over an occupied job with a reason. A new claim token invalidates the previous owner's screen. The API checks ownership and the current token under the warehouse row lock, alongside the existing revision check; changing the UI or reusing another staff member's token cannot bypass ownership. Warehouse-level revisions still require refresh if a different job changes the same warehouse state.

`staff-roster.test.ts`, `stock-v2-work.test.ts`, and `first-login-password.test.mjs` verify roster migration, password creation/gating, restart safety, concurrent claims, independent jobs, owner release, reasoned Admin takeover and stale-post fencing. Database tests use temporary local schemas.

## Shared Old-model pages

New operations now render the existing SO catalog and checkout, SO/PO summaries and amendment screens, Sales Return request and transfer board, Stock, role-specific Payments, Ledger, warehouse and delivery screens. The existing role menu and bottom tray remain in use. A scoped operations adapter maps New orders and stock to the shared page models and sends business writes only to New stock routes. Shared parties, staff and administration remain common master data; Old orders, payments and movements are never copied into New. Barcode/MRP imports, partial stock posting and refund tools remain available from their related pages.

SM quantity approval still gates booking beyond available stock. Return requests reserve the billed dispatch balance; SM approval does not change stock. Inspected warehouse receipt requires exclusive job ownership. Normal returns restore available stock; Damage and Expired returns are recorded as blocked stock. A discrepancy requires review before receipt. Delivery assignment and status changes do not create stock movements.

The shared SO test exercises extra-quantity approval, recalculated cart totals and full checkout while rejecting Old workflow writes. API tests cover atomic advances, order amendment, billed return limits, exact SM approval, warehouse ownership and repeat receipt fencing.

## Old closing-stock baseline

The one-time `scripts/import-legacy-opening.mts --apply` imports the verified New opening baseline into Old inventory. It validates the source hash and totals, matches barcode/MRP first and exact SKU/name with compatible MRP second, and creates separate products for unmatched variants. Equivalent same-name/MRP packs can share an Old SKU. Existing stock for matched products is reconciled to the physical closing quantity while reservations and blocked stock are retained. Unrelated products remain intact. Before values and the mapping are retained in settings; the source marker prevents repeat imports. New movements remain isolated.

Sales cards retain their layout and stock-first sorting with an Out of stock badge. Purchase rates, cost-derived margins and below-cost confirmation text are hidden from sales entry and search; purchasing screens retain their purchase fields.

For reconciled Old products, the import records a per-SKU cutoff. The IDs of existing sales dated at or before that physical closing cutoff are captured once as history and do not reserve the new baseline. New orders, including backdated entries, and active cart holds continue to reserve stock. Products outside the import retain their existing reservation rules.

## FIFO and barcode/MRP isolation

New dispatches record allocations to original Opening/Receipt movement IDs, quantities, receipt references, timestamps and unit costs. Consumption follows receipt date within the exact variant; another barcode or MRP is never substituted. Stock shows remaining receipt lots; the FIFO dispatch split table shows each source lot. Blocked Damage/Expired returns stay outside available FIFO lots. Existing unallocated movements are replayed in order for compatibility.

Old PO entry no longer overwrites an existing stocked MRP. A new barcode/MRP SKU is reused or created. GRC allows actual pack MRP and records its GRC reference on the resulting lot; confirmed receipt time governs new FIFO ordering. The one-time `split-legacy-barcodes.mts --apply` separates the five previously grouped opening barcode identities, retains audit backups, and validates all 548 source identities. Changed product MRPs are preserved while the original closing stock is placed in its own correct MRP variant. Catalogue variant options and stock chips show barcode, MRP and quantities separately.

## Operations analyst

`ana` is a Data Analyst with initial password `1234` and mandatory first-login password change. Provisioning is marked once and never resets a personal password. The API denies operational writes for analyst accounts, while allowing authentication, personal draft storage and client error reporting.

The Old and New Home views include Team performance and Order tracker tabs, date range, warehouse/person filters, newest-first grouped SO/PO counts, party/order/article search, current status, fulfilment owner where assigned and the next pending action. Sales completion is derived from actual delivery/receipt statuses; dispatch is not counted as final delivery. Historical closing records are labelled separately and excluded from operational completion rates. Warehouse statistics show recorded receipt/dispatch jobs and units, real receipt flags where recorded and current New claims. Missing activity attribution/checks are labelled Not recorded. Delivery/collection staff also show assigned, delivered and in-progress jobs, cash handover pending, recorded pickup-to-drop average and verified sales receipts recorded by that person. These figures measure recorded throughput and completion, not attendance or active working hours.
