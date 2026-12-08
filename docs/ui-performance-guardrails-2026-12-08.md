# UI performance audit - 8 December 2026

The audit covers the web application used on desktop, browser mobile and the mobile shell, including both workspaces. Stock, order, permission, pricing and physical-work rules are unchanged.

## Applied bounds

- Shared DataTable and 29 module table bodies accept source rows and a row renderer. Only ten visible records create React rows; filtering/search and exports still use the full source. Very large page counts use a numeric jump field instead of thousands of select options.
- Old and New catalogues show ten articles per page. The indexed article-search sheet is also paginated. Product selection searches the full catalogue but mounts at most 50 matches plus the selected item.
- Record-card lists use PaginatedList: accounts priority/party/dues, purchase and sales payment trackers, payment verification/advances, goods warrants, staff records, WhatsApp retailer mapping/catalogue/orders/wishlists/chats/service/failures, confirmation/shortage/packing registers, delivery exceptions, legacy warehouse queues and analyst staff cards.
- Off-page cards unmount their DOM and effects. Packing, shortage, confirmation, exception, message-failure and WhatsApp review fields retain only keyed draft data. Revision-keyed packing and exception cards start a fresh draft after a new server revision.
- Hidden, collapsed, offline or background confirmation/shortage/packing/failure registers do not poll. A shared polling hook allows one request at a time and removes timers/listeners on unmount. Workflow and delivery-exception polling already apply equivalent guards.
- SO, PO and stock exports are assembled only when requested. New-workspace spreadsheet parsing loads xlsx on demand. Shared currency/number formatters are reused across rows.

## Intentional complete views

Current editable bill/cart lines and an expanded delivery route remain complete so quantities, validation and the QR-selected stop are not hidden behind an unrelated page. Charts use daily/monthly aggregation, limited trend buckets or top-six rankings. Toasts cap at five. Owner reports, workflow search and SM approvals already use server pagination. Menus, role choices and short fixed status/metric arrays are not record queues.

Snapshot-based pages still receive the authorised snapshot; UI pagination does not truncate analytics, totals, reports, exports or business data. This change bounds rendering, module polling and client calculations. It does not replace snapshot APIs with a different backend data contract.

## Regression checks

Run npm test --workspace=@aapoorti-b2b/web and npm run build. GitHub CI now runs the web tests after building on every main push and pull request.

performance-bounds.test.mjs checks 10,000 source rows with only ten render callbacks; last-record search; off-page loader unmounting; retained drafts and revision reset; hidden/offline polling and overlap prevention; full-catalogue search with bounded options; and an AST audit rejecting eager table-body record maps and newly unbounded record-card maps unless an existing bound is documented.

Other tests cover order/stock totals, article-first PDFs, FIFO/variant selection, role scope, Old/New behaviour, warehouse physical checks, QR actions, workflow ownership, analytics refresh and server-paged owner/status views.
