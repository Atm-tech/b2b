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

On mobile the header includes a workspace selector populated from the current
user's permitted views and uses the existing navigation handler. Labels wrap,
forms use one column, and tables scroll inside their containers.

Local validation: frontend build, 17 web tests, and browser navigation through
Home, Users, Warehouses, Parties, Products, Purchase, Sales, Payments, Receipts,
Ledger, Stock, Delivery, Settings, Notes, Marketing and WhatsApp Wholesale at
desktop and 390px widths. Shared table search/clear and mobile workspace switching
were exercised. No business records were created. This checks the local seeded
admin screens; it does not substitute for populated-data acceptance checks of
every role and business transaction. Validation was completed locally before the owner requested the GitHub push.
