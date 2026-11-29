# B CONNECT workspace UI

The owner selected the Genesis Backup presentation as the visual direction for
the whole B2B application. Apply shared white cards, pale blue page backgrounds,
teal primary actions, dark teal navigation/action groups, clear labels, and
consistent spacing through `apps/web/src/bconnect-workspace.css`.

The stylesheet is imported after the main styles. Its application styling is
scoped to `.app-shell`; the separate Genesis operator and training screens retain
their own styles. Existing operational status colours, validation, form handlers,
permissions and data rules remain authoritative.

Shared panels have accessible headings. Shared tables provide multiword search,
visible filtered/total counts, a clear action, labelled scrollable regions and
column headers. Table searches filter the displayed rows and do not mutate source
records. Print styles hide the search controls. Dashboard metric cards with a
destination open it on a single click or keyboard activation.

Sales and purchase amendment forms put Back, Add product, Update and Cancel in
one action group below the editable products. Other existing full-width action
groups use the same tray treatment. These controls retain their existing event
handlers and disabled conditions. They are grouped in their forms; they are not
new global submit controls.

Home presents a catalogue of cards populated from the current user's permitted
views. Every module includes Home / Features navigation using the existing
navigation handler. The earlier mobile workspace dropdown has been removed. Labels wrap,
forms use one column, and tables scroll inside their containers.

Local validation: frontend build, 17 web tests, and browser navigation through
Home, Users, Warehouses, Parties, Products, Purchase, Sales, Payments, Receipts,
Ledger, Stock, Delivery, Settings, Notes, Marketing and WhatsApp Wholesale at
desktop and 390px widths. Shared table search/clear and mobile workspace switching
were exercised. No business records were created. This checks the local seeded
admin screens; it does not substitute for populated-data acceptance checks of
every role and business transaction. Validation was completed locally before the owner requested the GitHub push.

SM analytics include interactive salesperson comparison bars (value, quantity or distinct SO count), an order-status donut and daily booked-sales bars using IST dates. Buttons and chart rows filter the salesperson scope. Cancelled value/quantity are excluded; multi-product SOs count once. Charts display actual loaded data and a clear empty state when no sales exist.

## Mobile viewport

The owner requested an app-wide mobile zoom lock, including Pathak, Sita and Maroof. The initial HTML viewport and shared bootstrap module apply the same scale limits to login, all React routes and portal dialogs. Touch browsers block pinch/Safari gesture zoom and use pan-x/pan-y touch action; mobile form controls use at least 16px type to avoid focus zoom. Single-touch events and scrolling are not cancelled. The earlier Sales-only double-tap touchend suppression was removed because it could swallow rapid button taps. Desktop wheel zoom is preserved. Browser/OS accessibility overrides remain browser-controlled.

Headless touch-browser checks covered login, all three Genesis accounts, market controls, logout and SM Analytics, including scale metadata, gesture/pinch cancellation, unblocked single-touch scroll/taps and control font size. Actual phone/browser settings may override viewport restrictions.

## Salesman stock list and stock cutover readiness

Home's Stock tile opens the available-stock workspace. Salesperson stock lists hide zero quantities even when other display filters change; A-Z and available-quantity sorting, warehouse/brand/search filters and pagination remain available. PDF and Excel (.xlsx) export the complete filtered/sorted result, including rows beyond the visible page. Salesperson exports do not depend on sales-history loading.

The sales catalogue prioritizes in-stock products ahead of zero-stock products for every sort, using the selected warehouse when present. A grouped family defaults to an available variant. The quantity and Out of stock badge describe the selected SKU rather than combining different pack variants. Purchase catalogue sorting remains unchanged.

Receipt-confirmed PO quantities add physical stock. SO reservation/booking reduces available-to-book stock; outbound handover consumes physical stock once. Cancellation/release and normal/blocked returns retain their existing distinct handling.

Before the planned Monday, 30 November 2026 cutover: load and reconcile counted warehouse stock; reconcile historical S booked/pending records against real outstanding orders; enable strict no-short-stock booking by removing the existing SM-approved shortage exception; deploy and verify a complete receive/book/dispatch/return cycle. A local read on 29 November found 11,551 S product lines still Booked. This is a local-copy finding, not a production reconciliation or authorization to alter those historical orders. Disabling S login alone does not remove its pending stock holds. These UI changes do not import stock, change historical statuses or activate production strict mode.
