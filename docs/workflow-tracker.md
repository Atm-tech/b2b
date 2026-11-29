# Admin workflow tracker

Admin navigation includes **Workflow Tracker** in both menu modes. Search by customer/supplier/dealer name, public SO/PO reference, line ID or the last four numeric digits. Suggestions are debounced, ranked and paginated at ten. Numeric suffix matching also supports references containing separators. Select a suggestion to load its canonical reference and order type; the final tracker lookup remains exact and case-insensitive, and ambiguous exact references are rejected.

`GET /admin/workflow-tracker?reference=...&side=Auto|Sales|Purchase` authenticates the user and permits Admin only. The report reads a repeatable-read, read-only PostgreSQL transaction through a reporting helper that does not invalidate operational caches. It never advances a stage, reconciles a ledger, approves a return or posts stock/payment movements.

The backend projects separate Goods and Money routes. Linked returns, delivery exceptions, visits and refunds add a third route. Every station provides its state, responsible role, recorded owner, evidence, completion instructions and next applicable milestone. The web UI renders these server-provided states and refreshes every 30 seconds while visible.

Assignment is separate from agent acceptance and physical handover. Submitted payments are separate from Accounts verification. Partial receipt/delivery remains partial. Completed historical statuses do not invent missing packing/handover proof. Recorded supplier/historical returns and generic later-return financial effects remain review-required when their resolution cannot be established from linked data. A reconciliation check is not a supervisor closing approval.

Old/new flow cohort is deliberately **Unclassified** until the actual cutover identity and approved mapping exist. The tracker must not guess from dates or usernames. Channel ownership is displayed from case records when present. No operational permissions are granted by the tracker.

Validation covers role rejection, exact/line lookup, partial PO receipt, packing/acceptance/handover separation, missing legacy proof, partial routes, cash verification, return-finance gaps and excess-credit reconciliation. Local PostgreSQL integration creates an isolated schema inside a transaction and rolls it back. Production was not modified or deployed by this change.

`GET /admin/workflow-tracker/search?q=...&side=Auto|Sales|Purchase&page=1` uses the same server-side Admin check and read-only transaction. Search values are parameters and literal matching does not treat `%` or `_` as SQL wildcards. Copy buttons and a 550 ms long press copy the exact SO/PO reference; pointer movement/cancellation stops a pending hold. Copying does not expand, collapse or select an order. Expanded purchase/sales cards and warehouse order details expose Copy controls.
