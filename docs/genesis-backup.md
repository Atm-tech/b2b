# Genesis Backup

This module reuses the B CONNECT sign-in and API engine. Its dataset and DCOs use
`GENESIS_DATABASE_URL`, a separate logical PostgreSQL database. If omitted, it
uses the existing server credentials with the database name `aapoorti_genesis`.
It rejects a URL pointing to the B2B logical database. It can use the same PostgreSQL server without provisioning a
new hosting service. All module tables are additionally qualified under the
`genesis_backup` schema. Only login accounts and sessions use existing B CONNECT
authentication. The module never imports products, stock, payments or orders into
B2B business tables.

## Setup

1. Provision a separate logical database and configure `GENESIS_DATABASE_URL` in
   the existing API environment. Use TLS for hosted PostgreSQL. The login needs
   permission to create the module schema and tables on its first request.
2. Build domain, API and web with the repository build commands, then deploy the
   API and frontend together. Existing login remains unchanged.
3. Open Admin > Genesis Backup. Upload the GP closing workbook. Create the three
   operator accounts there with individually chosen passwords of at least 4
   characters. Existing accounts are never overwritten.
4. Validate one small exported DCO in the actual Genesis importer before general
   use. Its exact delimiter/header expectations have not been supplied.

Reserved logins: `pathak` (Mr. Pathak), `sita` (Miss Seeta), and
`maroof` (Miss Maroof). They have the restricted `Genesis Operator` role.
Other roles cannot open this module. Admin manages uploads, accounts, archive
downloads and document review; only these operators create DCOs. Operators see
their own documents; Admin can review all documents.

## Dataset

Initial source: `GP CLOSING 28.11.26.xlsx`, SHA-256
`a45e340916f8fb3d3ac827435025a9a07563d62941ecf32727307a6c04eca91e`.
It contains 260 items with total closing quantity 10,178. Columns are BARCODE,
ARTICLE, MRP, RSP and CLOSING. Four item codes are alphanumeric. Text barcodes and
leading zeros are preserved. Duplicate barcodes, missing/invalid numbers and
formula-based source fields are rejected. HSN and UOM are absent and remain blank.
Source Stock Point is GP, as confirmed by the user.
Quantities and CLOSING must be whole numbers. Decimal points are rejected in
barcodes; alphanumeric identifiers and leading zeros remain supported. MRP, RSP
and amounts retain decimals. Catalogue, draft display and final lines use A-Z
article ordering; exact barcode scans retain priority in predictive search.

Uploaded CLOSING is the opening GP stock. Available stock is opening minus final
dispatches. Zero-stock products and quantities exceeding availability are blocked
in the editor and on the server. Final DCO creation, stock deduction, movement
history and draft completion commit atomically. Sorted item-row locks prevent
concurrent operators from overselling. Retries cannot deduct stock twice.
Drafts and holds do not reserve or dispatch stock; finalization rechecks stock.

Reuploading identical bytes preserves the existing balance. A different upload
creates a new closing snapshot. Old drafts retain original item prices but use
the CURRENT active stock pool, with its dataset ID recorded on the DCO.
Availability refreshes every ten seconds and on window focus. Existing DCOs count
when initializing stock tracking; legacy overdrawn items have zero availability
without changing their history. Archives include balances and dispatch movements.
B2B inventory remains separate. Saved DCO item details remain immutable.

Local source intake (no database connections):

```powershell
npx.cmd tsx scripts/intake-genesis-dataset.ts 'C:\Users\Windows11\Documents\GP CLOSING 28.11.26.xlsx'
```

This creates an ignored `.local/genesis-backup/datasets/` version containing the
unaltered source workbook and validated JSON. Neither file enters Git.

## DCOs and exports

Desktop scanner mode is the default for USB/Bluetooth keyboard-wedge scanners.
The input receives focus after Start/Resume is enabled. Exact barcodes resolve on
Enter, Tab, or 200 ms of idle time when no suffix is sent. Selection focuses the
quantity field; Enter adds the quantity and returns focus for the next scan.
Typing/search mode disables automatic idle selection and retains predictive
suggestions. Scanner input is captured from non-editable focus, but never hijacks
remarks, quantities or other editable controls. This keyboard flow was tested in
a browser; actual scanner hardware is not attached to the test environment.

Destinations: New Market, Kolar, Awadhpuri, Indrapuri and Kohefiza. Scan with a
keyboard barcode scanner, enter an item code, or use camera scanning where the
browser provides camera access; ZXing decodes standard 1D product barcodes without requiring BarcodeDetector. Camera requires browser permission and HTTPS
in a hosted deployment. Actual hardware/camera scanning has not been tested.

Prepare a draft by choosing New DCO, tagging a destination market and pressing
Start DCO. The large centered Scan product button focuses the barcode scanner
input; camera scanning is an additional option. Repeated scans combine quantities
for the same product. Changes autosave to PostgreSQL. Put on hold persists the
latest quantities and allows starting another draft. Resume DCO restores the
original dataset, market and quantities after logout, reload or server restart.
Review DCO opens final review before Save & Print. Finalization and
draft completion commit together. Revision checks reject conflicting edits from
another tab.

Every Started, Updated, Held, Resumed and DCO Created action stores actor name,
username, internal ID, server timestamp and full before/after draft values. History
is available to the owner and Admin. The full archive includes drafts and history.

Saved documents are immutable. Server timestamps and creator names are taken
from the authenticated session. Transactional save keys prevent duplicate DCOs
when retrying an uncertain save. The `DCO/GB00000001/26-27` numbering namespace
distinguishes fallback documents from Genesis-generated DCO numbers; these are
not Genesis challan barcodes.

- Printing: individual DCO, all DCOs in the selected date/market range, or the
  register plus product-wise quantity summary. Today, Yesterday and Custom ranges
  use IST day boundaries on the server. Admin sees all operators; each operator
  sees only their own records.
- PDF: challan layout based on the supplied sample, with source, destination,
  item details, totals, remarks, Prepared By and Checked & Passed By. Print the
  downloaded PDF through the browser/PDF viewer.
- Save opens a print/export dialog. The register supports individual DCO export,
  checkbox selection, Select all, and full filtered date-range export.
- Ginesys import: DCO Number, Barcode, Quantity and Market. Defaults to no header.
  Combined exports retain the DCO number on every line, even across a full day.
- Detailed report: document, timestamp, creator, market, product, quantities, rates
  and amounts. Includes headings by default.
- Cumulative quantities: one row per market and barcode across selected DCOs, with article,
  total quantity and actual total amount. Includes headings by default.
- Legacy barcode + quantity: Barcode, Quantity and Market columns, no header by default. Multiple DCOs must
  use separate files so document boundaries cannot be lost.
- All profiles support Excel and tab-separated TXT with CRLF endings. Column
  headings can be enabled explicitly. Excel barcodes are text, quantities have
  integer formatting, and rates/amounts have two decimal places.
- DCO-by-DCO layout creates a ZIP with one complete Excel or TXT file per DCO.
  A combined layout produces one file for all selected records. Exports are
  read-only and never consume stock a second time.

All exports are generated from persisted DCOs and checked against the requesting
account's access. Names, MRP, RSP and amounts are excluded from the Ginesys and
barcode import formats. Legacy fractional quantities are never silently rounded
for import; they require review. Amounts are calculated
using the uploaded RSP and quantity. Admin can export a complete JSON archive
containing every dataset, original workbook bytes, active version, saved DCO and
retry metadata for future migration. Authentication credentials are not included.

## Validation

```powershell
$env:GENESIS_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/genesis_test'
npm.cmd test
```

Integration tests require an explicitly configured localhost database whose name
starts with `genesis_test`. Without it, the database integration test is skipped.
Tests cover access restrictions, alphanumeric/leading-zero barcodes, invalid
uploads, concurrent retry, immutable history, dataset changes, exact export
values, archive contents and isolation from B2B tables.

This change has been built and tested locally. No production dataset, account,
service or configuration has been changed by this implementation.

## Operator screen and isolation requirement

Keep this dataset, stock balances, drafts, DCOs and audit history separate from B2B business data in every environment and future migration. Only authentication is shared. Never copy the GP workbook or its rows into B2B product or stock tables. Local workbooks, database files, credentials and runtime backups stay outside Git.

Start or resume opens a dedicated DCO scanning screen. The fixed bottom tray provides Scan, Hold, Save draft, Back to dashboard and the next action. Back to dashboard saves the draft without finalizing it. Click In Progress or On Hold to continue. Overstock attempts open a popup showing product, barcode, available stock and requested total; invalid quantities are blocked.

For mobile camera testing, open the deployed HTTPS frontend, allow camera permission, start a DCO and choose Scan with camera. Camera scanning requires browser BarcodeDetector support; manual barcode/product search remains available. A phone cannot reach the computer through 127.0.0.1, and ordinary HTTP LAN addresses do not provide the secure context required for camera access.

## Temporary operator credentials (explicitly requested for handover)

| Login | Name | Temporary password |
| --- | --- | --- |
| pathak | Mr. Pathak | 1234 |
| sita | Miss Seeta | 1234 |
| maroof | Miss Maroof | 1234 |

These are the temporary operator passwords requested by the owner for mobile testing. The separate source dataset, stock and existing DCO snapshot are committed under `backups/genesis/gp-2026-11-28.json` at the owner's explicit request. This snapshot is an archive, not an automatic deployment seed. Restore only into a separate Genesis database; preserve creator IDs when mapping the three authentication accounts. New scans after this snapshot are not automatically committed. Database connection passwords, API keys and session tokens are excluded.

## Hosted initialization

The separate `aapoorti_genesis` database must exist on the shared PostgreSQL server. When GENESIS_DATABASE_URL is unset, only the database name is derived from DATABASE_URL; no B2B tables are used. An explicit GENESIS_DATABASE_URL overrides this choice. Production startup restores the owner-authorized committed GP snapshot only if the Genesis datasets table is empty, under a transaction and advisory lock. Operator ownership is mapped by username to hosted authentication IDs, with original IDs retained in audit payloads. Nonempty Genesis databases are never reseeded.

Camera decoding now uses a lazy-loaded ZXing browser reader, including browsers without native BarcodeDetector. Frames stay on-device; audio is not requested. Closing the camera or leaving the scanning screen stops its tracks. Tested with native BarcodeDetector disabled and a generated EAN-13 camera stream; real phone hardware still requires user verification.

## Multiple DCO export

Choose Today, Yesterday or Custom date range in Saved DCOs. Tick individual rows or Select all, then Export selected DCOs; Export full date range includes all matching records. Choose Excel or TXT and One combined file or DCO by DCO separate files (ZIP). All profiles include Market. Ginesys now has four columns in order: DCO Number, Barcode, Quantity, Market; barcode exports retain Barcode and Quantity as the first two columns, followed by Market. Cumulative quantities group by market and barcode, so destinations never merge. Print/PDF already show each DCO destination.
