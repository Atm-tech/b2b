# Sales return handover

Salespeople choose their own SO, the quantities to hand over, and a Normal, Expired or Damage category. ?Return to warehouse? creates a Pending SM request and an in-app notification. The server generates the category, SO, salesman and item note. A pending request reserves the remaining return entitlement; it does not create inventory or a completed sales return.

Only SM can approve. Approval notifies the warehouse assigned to the original sale; only approved handovers appear in its receiving queue. Warehouse staff enter physically checked quantities for every item and confirm the condition. Quantities must match the approved request exactly. A mismatch is flagged to SM and the salesman, with no inventory change. SM rejects a discrepancy before the salesman submits a corrected request.

Receipt is transactional and cannot add the same inventory twice. Normal goods enter available inventory. Expired and Damage goods enter blocked inventory with an explicit return-condition tag and separate warehouse stock tabs. The original SO, generated note, SM note, warehouse inspection note and actors are retained. Completed sales returns are created only at receipt. This handover does not create refunds or change the original invoice.

The old direct sales-return endpoint is blocked for managed sales accounts, including SM, to prevent bypassing the approval and receipt stages. Existing historical returns are not rewritten. Tests use an isolated transaction/schema on local PostgreSQL and verify the HTTP handover, permissions, quantity caps, notifications, rollback, mismatch handling and duplicate receiving.

## Warehouse and field operations

Warehouse Home provides Receive goods, Dispatch orders, Receive returns and Check stock. Dispatch preserves the existing validation and WhatsApp packing controls in separate tabs. Operational queues are searchable and show ten entries per page. Managed s1-s4/SM orders enter the warehouse queue after warehouse scoping; unrelated legacy s history remains excluded.

Outbound Delivery and Collection Agent accounts use assigned jobs, collections and returns. Inbound-only staff retain receiving jobs without sales returns. Return selection is server-scoped to explicit SO assignments, including collection assignments. Exact logins or unique active display names are accepted; ambiguous display-name matches are rejected. Pending quantities across all requesters share one remaining-return cap. The same SM approval, warehouse inspection and Normal/Expired/Damage stock handling applies. Existing bill-adjusted delivery exceptions cannot be submitted again through this handover.

Collection uses assigned dues, payment amount and photo proof. Uploading proof does not verify a payment or grant financial approval access. These changes were prepared locally; deployment is separate.

## App collection assignment and warehouse routine

App SO checkout tags an active collection person before an unpaid bill is finalized. The tag is saved atomically with the cart. Existing follow-ups and unambiguous historical tags are imported on API startup without sending new notifications. SM can transfer with an assignment version and reason; history preserves previous collector, next collector and actor. Collection queues and follow-ups use the current tag. A transferred agent is blocked from collecting through both payment entry and route cash completion, or reclaiming the case through a payment promise. Delivery custody and financial collection assignment remain distinct.

The collection desk shows assigned SOs before delivery, but payable follow-ups retain the existing delivered-balance and Accounts-verification rules. One visit report can include multiple currently assigned SOs, a route, location, outcome and reason. It requires SM retry/return/rejection; the report alone changes no bill or inventory. Item-level return handover retains the separate SM/warehouse chain. Undelivered route goods use the existing delivery-exception evidence and adjusted-bill workflow; managed app SO decisions require SM, while historical WhatsApp owner permissions are preserved. Route reports include receipts, visits, goods handovers and delivery exceptions, with CSV export.

Warehouse follows IN receipt, SO count/packing, DCO creation, agent tagging and physical handover. Packing rechecks use the same WhatsApp feature flag, approval/retailer-consent requirements and backend services; enabling the app interface does not turn disabled packing reviews on. Managed app SOs are eligible for the existing recheck service. Active reservations and other managed orders are protected at finalization. Warehouse Returns includes both delivered-sale handovers and undelivered delivery-exception receiving, with proof/inspection checks and no duplicate stock credit.

Validated locally with isolated PostgreSQL schemas, web interaction tests, build and authenticated read-only API smoke checks. No production deployment is included.
