# Parallel App and WhatsApp work

A selected SO, PO receipt, DCO, collection SO or delivery-exception case has one active channel. Selecting a different case remains independent. Lists and navigation do not lock an entire account. Warehouse processing and delivery processing use distinct stages of a DCO; collection receipts also fence their affected route when the WhatsApp routine updates that route.

Open in App selects that work item before its controls become available. When WhatsApp owns it, App shows its active channel, an Open in WhatsApp link where that role has a corresponding routine, and Reset & take over. WhatsApp presents the App link and a reset/takeover button when the item is already active in App. These controls retain existing order, warehouse, assignment and role permissions. App-only cases remain in App.

Reset requires a reason in App. The WhatsApp reset button records an explicit reset/takeover action. Each takeover advances the version and records previous channel, next channel, actor, time and reason. Channel history is available on the work card. It resets unfinished input/confirmation state; committed quantities, payments, stock, approvals and evidence are retained. A fresh screen is required after transfer.

Ownership persists across refreshes and service restarts until an explicit takeover. App mutations carry the selected case versions. Staff WhatsApp buttons use phone-bound, versioned action tokens; replies use a persisted selected-case session. Old buttons stay invalid even if ownership later returns to WhatsApp. Legacy direct mutation buttons require a fresh item selection. Checkbox DCO selections acquire every selected SO.

Business transactions hold shared locks on the relevant ownership rows. A takeover waits for an in-flight fenced transaction, and every later old-version transaction fails before writing. Read-only access does not confer mutation rights. Automated notification/retailer-consent processing is distinct from an operator choosing between App and WhatsApp.

Verification uses isolated local PostgreSQL schemas and mocked messaging: simultaneous channel selection, independent SOs, App-to-WhatsApp and WhatsApp-to-App takeover, replayed buttons, stale HTTP mutations, transaction fencing and versioned UI reset. No live WhatsApp message or production data change is required by these tests.
