# Aapoorti POS: shared backend and thin Android app

The B CONNECT API hosts `/pos/` and `/pos/api/`. POS uses a dedicated logical
PostgreSQL database, `aapoorti_pos`, on the existing PostgreSQL server. Set
`POS_DATABASE_URL` to use another PostgreSQL instance. The connection guard rejects
the B2B logical database; POS never writes its users, stock or bills into B2B tables.
When no explicit POS URL is set, first access creates `aapoorti_pos` using the
existing server's CREATEDB permission. If that permission is unavailable, provision
the database and set `POS_DATABASE_URL`; there is no fallback into B2B storage.

First-time setup requires an active B2B Admin's username/password, verified by the
existing backend authentication function. This does not claim or replace the B2B
Admin's terminal session. Setup creates the first POS Admin with a separate name
and six-digit PIN. Subsequent POS users, including one Head Cashier, are created
by that POS Admin. No demo credentials, selectable demo roles or browser-local
sales are included in this application. One stock point, MAIN, starts with zero
stock; receive counted opening stock before selling.

Pricing, discounts, permissions, stock checks, holds, returns, checkout and cash
settlement execute on the server. The database stores POS state and hashed-token
sessions. Every operation locks the state row and commits before sending a
response. Concurrent cashiers cannot spend the same stock, and idempotent bill
references protect checkout retries. This first release uses a single serialized
state record, suited to an initial connected-counter rollout; partitioning or
normalizing the state for higher throughput remains server work, without an APK
change. Database-dependent integration tests are listed separately from fixture
tests; tests using the transaction fixture do not prove cloud database performance.

The Android package is `com.aapoorti.pos`, labeled **Aapoorti POS**. It uses the
device's installed WebView rather than bundling Chromium, loads UI from the
trusted HTTPS POS server, and exposes a versioned, narrowly scoped print bridge.
The native printer path accepts only bounded 384-dot image receipts, uses the
paired printer, and requires native confirmation before writing. It does not
launch the external print helper. Android camera permission is granted only to
the configured origin. Third-party frames, file access and mixed content are
disabled. Barcode decoder code is loaded on demand. Source is under
`apps/native-pos/`; the internal APK is served at `/pos/aapoorti-pos.apk`.

Tap the native **Aapoorti POS** header to reload updated UI. Long-press it to change
the trusted HTTPS server. Routine screens, business rules and API implementations
can be updated on the backend without reinstalling. New Android permissions or
new native capabilities can require a new APK. Native bridge API version is 1.

The provided APK is an internal debug-signed build, not a Play Store production
release. Preserve its signing key outside Git for compatible internal updates;
configure controlled release signing before external distribution. Build outputs
and keystores are ignored. No passwords, API tokens or database URLs belong in
the APK, source, documentation or logs.

The existing Vercel scanner demo remains separate. Its browser-local data is not
silently imported. Offline checkout is not supported: the server must confirm a
sale before the app offers its saved receipt for printing. Payment/refund records
do not execute external card or UPI transfers.

Validation: API TypeScript build; `pos-connection.test.ts` (DB separation);
`pos-routes.test.ts` (setup authorization, permissions, concurrent checkout,
idempotency and persisted sessions); existing API/domain suites; native compilation
and APK signature verification. The complete UI and actual native print transport
must additionally be checked on the intended tablet/printer.

## POS error log book

More ? Report error lets any signed-in operator record an issue note. More ? Error log is POS Admin-only and supports reference/message/cashier/terminal search, open/all filters, and a resolution note. API errors receive a reference ID; frontend runtime, rejected promises and caught printer failures are reported best-effort while signed in. Logs live in the POS database, retain the newest 2,000 entries, and show up to 100 matches at a time. Passwords/PINs/tokens and mobile numbers are redacted from recorded messages. Request bodies and authorization headers are never copied into entries. If the database is unavailable, the server prints a reference to infrastructure logs; it cannot promise a durable database entry during that outage. Client reporting does not retry or create a recursive error loop.

## Offline counter (v0.2)

The APK stores the workspace and outbox in private SQLite with WAL, FULL durability and revision comparison. The device signs batches with a non-exportable Android Keystore P-256 key. Browser tests use IndexedDB and WebCrypto. The POS shell is cached for cold starts. Ordinary UI and supported business-rule updates are served remotely; native capability changes still require an APK update.

Open a terminal and cashier shift online, then use More > Offline & Sync > Prepare offline counter. Choose the per-product stock reservation. Preparation pins the catalogue and promotions, reserves available stock exclusively for this device, and grants 24 hours of offline sales. A cached successful cashier PIN is required after logout. Sales, customers, holds, petty cash, operator/error notes and cashier close use durable local events. Receipts print only after storage commits. Price and payment validation also run locally.

Signed batches contain stable event IDs, device sequence, allocation ID and domain version. The server recalculates bills from the allocation's rules, verifies the device and stock, and saves business changes and acknowledgement IDs in its existing database transaction. Exact replays return the existing ACK. Different content, out-of-order sequences and invalid reservations stop at the conflicting event. The client removes only matching acknowledged IDs and hashes, retaining the rest. Sync attempts every 15 seconds and on reconnect. Admin can inspect devices, allocations and conflicts in Offline & Sync.

Reserved stock is never automatically released on expiry: paid receipts may still be pending. Sync and close the cashier session to return unused stock. Administration, new device setup, stock receipt, global return authorization and settlement need an online administrator. Other devices cannot spend this device's reservation. Do not clear app data or uninstall while records remain pending. Local storage is bounded at 16 MB; sync regularly. Offline mode cannot guarantee operation beyond an expired grant, exhausted reservation, failed storage or unresolved conflict. This initial implementation uses one serialized POS state record and is intended for a controlled pilot before larger-scale deployment.
