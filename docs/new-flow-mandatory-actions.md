# New-flow mandatory actions and cutover policy

English v2.0 - 29 November 2026. Old activity was not fully reconciled. Start new operations only with approved openings, explicit legacy treatment and completed technical release gates. This document does not execute a cutover or change live data.

The companion PDF opens with four diagrams: order/goods, money, returns/refunds and old-to-new cutover.

## Old and new flows: the boundary
Role: ALL ROLES
Module: Cutover policy / Mandatory checklist

- [ ] Purpose: The old flow was not fully reconciled. Start the new flow with approved opening stock, balances and complete transaction evidence.
- [ ] Cutover is not executed: This document does not separate databases, reset balances, expire accounts or enable stock restrictions. These are operating requirements; technical release gates remain separate.
- [ ] Transaction identity: Use the approved cutover timestamp and legacy/new-flow identity. A date filter or a new username alone does not separate operational books.
- [ ] When to tick a box: Tick only after the real action is complete and its evidence is attached. Missing evidence or a mismatch means the next stage must stop.
- [ ] Every handover: Sender and receiver must confirm the reference, quantity or amount, time and custody. Approval is not a substitute for physical receipt or actual payment.
- [ ] Incomplete work: Keep the case pending with a named owner, next action and deadline. Never create false Received, Delivered, Paid or Closed statuses to finish a day.
- [ ] Coverage: Purchase, inward, warehouse stock, sales orders, dispatch, delivery, collection, returns, credit/refunds, audit and channel ownership are included.

**HOLD / STOP:** Do not open the new operational books until opening stock, opening balances, legacy-case treatment and technical release gates are approved.
**Evidence / handover:** Business owner, Accounts, SM and Warehouse approval. Final cutover date and time: TO BE APPROVED.

## Admin and owner: execute the cutover
Role: ADMIN / BUSINESS OWNER
Module: Legacy separation / Opening approval

- [ ] Approve the cutover plan: Record the date and time in IST, new-flow identity, scope, owners and fallback plan. No final cutover timestamp has been approved in this document.
- [ ] Back up and verify recovery: Snapshot legacy orders, stock lots, holds, payments, ledgers, returns, approvals and audit history. Record a successful restore or read-back check.
- [ ] List unresolved work: List open PO/SO/DCOs, undelivered goods, customer/supplier dues, advances, unverified receipts, agent cash, returns and disputes by owner.
- [ ] Decide each legacy case: Choose legacy settlement, approved carry-forward or an open dispute. Link old and new references without duplicating stock, receipts or liabilities.
- [ ] Review holds and goods in transit: Release, retain or transfer old reservations only after review. Goods physically with an agent, supplier or transporter are not warehouse opening stock.
- [ ] Approve and freeze openings: Approve warehouse counts by condition and Accounts schedules for bank/cash, AR/AP, advances, credits, refunds and agent custody. Version and sign the opening register.
- [ ] Restrict legacy transactions: Implement and test the approved policy that stops new transactions in the old flow. If reference access remains, verify that it is read-only.
- [ ] Control carry-forward posting: Require approval, an original reference, a unique migration key and an audit record. A failed or retried import must not post an opening twice.
- [ ] Release booking: Close all release blockers, pass role tests and obtain written owner approval before opening the new flow.

**HOLD / STOP:** Disabling the old s login does not reconcile its holds, reservations, stock or financial dues.
**Evidence / handover:** Backup ID, legacy exception register, signed opening register, access test, carry-forward mapping and release approval.

## Master data and access: validate first
Role: ADMIN + DATA ANALYST + ACCOUNTS
Module: Users / Products / Parties / Warehouses

- [ ] Staff identity and scope: Verify each person's individual active login, role and warehouse scope. A shared account must not hide responsibility.
- [ ] Test permissions: Test own sales access, SM approvals, warehouse receipt, assigned delivery, assigned collection and Accounts verification. Reject another person's unauthorised edit or collection attempt.
- [ ] Product identity: Verify SKU, variant, barcode, pack size, unit and conversion. Similar names are not enough to merge products or balances.
- [ ] Commercial data: Validate purchase/sale rates, configured tax mode/rate, customer type and authorised discounts. Check that displayed and recorded totals match on a trial order.
- [ ] Party identity: Verify customer/supplier details, addresses, contact numbers, applicable GST details, sales owner and payment terms. Review duplicate parties before any merge.
- [ ] Warehouse setup: Match locations, users and product permissions. Separate usable, reserved/booked, damaged and expired stock categories.
- [ ] Opening ownership: Link every opening stock line and balance to approved source evidence. An unreconciled historical total is not an approved opening.
- [ ] App and WhatsApp: Allow one active channel per SO/DCO/case. Test reasoned reset/takeover, version checks and retention of saved proof, payments and stock movements.

**HOLD / STOP:** Do not start entry with a wrong SKU/unit, duplicate party, incorrect role or missing warehouse scope.
**Evidence / handover:** Signed master checklist, sample order/receipt, role-scope tests and approved opening mapping.

## Purchaser: PO and supplier follow-up
Role: PURCHASER
Module: PO / Supplier / Purchase return

- [ ] Confirm supplier and destination: Choose the correct supplier, receiving warehouse and delivery mode. Verify the party identity.
- [ ] Enter exact PO lines: Check SKU/variant, unit, quantity, rate, expected total, weight and delivery date. Attach supplier references or invoices when available.
- [ ] Record approval and terms: Obtain required purchase approval and record supplier terms. Send advance/balance requests to Accounts with the PO reference.
- [ ] Check actual payment status: Use the Accounts transaction and payment reference. A payment request or forwarded screenshot does not mean the supplier has been paid.
- [ ] Tag pickup or supplier drop: Identify the inward agent or supplier delivery and share quantities and destination. Do not create duplicate pickup tasks for one PO.
- [ ] Report differences: Record shortages, excess, wrong goods, damage, expiry and remaining quantities with evidence and an owner. Never mark missing goods received.
- [ ] Close the PO correctly: Check warehouse-accepted receipts, supplier documents, remaining quantities and commercial adjustments before requesting closure.
- [ ] Control purchase returns: Select the original PO/receipt/lot, quantity and reason. Obtain approval, warehouse outward proof and supplier acknowledgement; Accounts must confirm the payable/credit adjustment.

**HOLD / STOP:** A PO does not increase stock. Purchase-return approval alone is neither physical dispatch nor supplier financial credit.
**Evidence / handover:** PO, supplier document, approval, pickup/drop task, receipt references and supplier/Accounts adjustment acknowledgement.

## Inward delivery: prove the pickup
Role: IN DELIVERY
Module: Supplier pickup / Transit / Warehouse handover

- [ ] Accept the assigned task: Read the PO, supplier, address, destination and expected goods. Work only on an assigned pickup.
- [ ] Check readiness: Confirm supplier readiness and any required payment clearance. Report missing approval before proceeding.
- [ ] Count actual goods: Verify SKU, pack/unit, quantity, weight and visible condition. Do not copy expected quantities without counting.
- [ ] Record pickup evidence: Attach time, supplier challan/document, photos or weight proof and actual quantities. Record the balance for a partial pickup.
- [ ] Maintain transit custody: Picked goods remain in agent/transit custody until accepted by the warehouse. Do not make them available warehouse stock.
- [ ] Report issues: Record shortages, delays, damage or route issues immediately with evidence. Do not accept substitutions or extras without required approval.
- [ ] Hand over at the warehouse: Confirm count, weight and condition with the receiver. Record both people, time, accepted quantity and remaining transit balance.
- [ ] Complete against receipt: Verify the warehouse acceptance reference. Avoid duplicate handovers and assign unresolved discrepancies to an owner.

**HOLD / STOP:** Supplier pickup is not warehouse receipt. A partial receipt credits only the physically accepted quantity.
**Evidence / handover:** Assigned task, supplier pickup evidence, transit quantity and warehouse receipt acknowledgement.

## Warehouse IN: count before stock increases
Role: WAREHOUSE
Module: Goods receipt / Lots / Stock condition

- [ ] Check the reference: Verify PO/task, supplier, warehouse and legacy/new identity. Never enter opening stock again as a fresh PO receipt.
- [ ] Count physically: Count each SKU/variant, unit/pack conversion, quantity and required weight. Compare documents with actual goods.
- [ ] Inspect condition: Separate normal, damaged, expired and disputed goods. Record required lot, batch and expiry information.
- [ ] Enter the exact receipt: Use full or partial quantities based on the count. Record differences and evidence; obtain approval for excess receipt where required.
- [ ] Record proof and receiver: Attach challan/invoice, count or weight/photo proof, receiver identity and receipt time.
- [ ] Verify the stock result: Accepted normal goods enter usable stock; damaged/expired goods enter tagged blocked stock. Retrying the same receipt must not add stock twice.
- [ ] Assign remaining work: Record the pending PO quantity, transit balance and supplier discrepancy owner. Do not mark a partial receipt complete.
- [ ] Reconcile lots daily: Match physical lots, stock summary, commitments and blocked goods. Make corrections only through authorised, reasoned adjustments.

**HOLD / STOP:** Do not confirm receipt without physical count/proof or while a unit mismatch remains unresolved.
**Evidence / handover:** Receipt ID, PO/task, item counts, condition/lot, evidence and stock movement reference.

## Sales S1-S4: book a clean SO
Role: SALESPERSON
Module: Home stock / Catalogue / SO / Customer terms

- [ ] Use your own account: Review your customer and orders. Check warehouse-specific stock using the home list, sorting and filtered PDF/Excel export.
- [ ] Verify the exact product: Select warehouse, SKU/variant, unit, pack and available quantity. Do not substitute a different variant for an out-of-stock item without approval.
- [ ] Check customer and bill: Verify party, B2B/B2C eligibility, address, rates, configured taxes, discount, delivery and payment terms.
- [ ] Confirm reservation: Check the cart hold and final booking confirmation. Strict mode must reject shortage booking/amendment, including attempts using old approvals.
- [ ] Tag the collector: Select the responsible collection person on the final SO. Review advance/cash terms and the balance; resolve a missing mandatory assignment before confirmation.
- [ ] Record real advances: Enter only money actually received, with mode, reference and evidence. Submitted and Accounts-verified receipts are separate statuses.
- [ ] Review and confirm once: Check party, items, total, warehouse, collector and commitment. Retry the original request after a network failure instead of creating a duplicate SO.
- [ ] Follow up after booking: Share the SO number and review oldest pending delivery/payment. Obtain approval for changes; do not silently edit the historical invoice.
- [ ] Request returns correctly: Select the original own/assigned SO, eligible quantity, condition and reason. Follow the return approval, receipt and financial-resolution checklist.

**HOLD / STOP:** Do not book unavailable quantities, wrong parties/variants, unauthorised rates or orders missing a mandatory collector assignment.
**Evidence / handover:** Confirmed SO, original bill, warehouse/collector tag, payment terms and evidence for any advance receipt.

## Warehouse OUT: packing to handover
Role: WAREHOUSE
Module: SO checks / Packing / DCO / Dispatch

- [ ] Open an eligible SO: Verify new-flow identity and warehouse. Do not dispatch cancelled or already dispatched lines again.
- [ ] Recount and inspect: Check item, variant, unit, actual quantity, condition and required weight. Use normal usable stock for normal dispatch.
- [ ] Report packing differences: Record shortages, damage and weight issues with exact counts and proof. Obtain required SM/customer approval before finalising a changed bill.
- [ ] Match the final bill: Match packed quantities to the final approved bill/SO and confirm the approved treatment of any pending/cancelled balance.
- [ ] Prepare the DCO: Include only checked, ready SOs. Check for duplicate lines/dockets and incorrect customer grouping.
- [ ] Confirm agent and route: Verify the authorised agent, vehicle/route and SOs. For self-collection, obtain authorised customer acknowledgement.
- [ ] Record physical handover: Record sender, receiver, item counts, proof and time when goods actually leave. Packed/ready status is not physical dispatch.
- [ ] Verify stock and custody: Reduce physical warehouse stock once. Do not deduct reservations/bookings a second time. Match agent custody to the stock movement.
- [ ] Carry forward remaining work: Record partial dispatch, failed handover and remaining goods with the correct status and custodian.

**HOLD / STOP:** Do not release goods with unapproved discrepancies, a mismatched bill, missing agent/proof or insufficient usable stock.
**Evidence / handover:** Packing approval, final SO/bill, DCO, item-wise handover acknowledgement and stock movement.

## Delivery Manager: control assignments
Role: DELIVERY MANAGER
Module: Pickup / DCO / Route / Transfer

- [ ] Review oldest pending work: Check eligible unassigned pickups/deliveries, warehouse scope, route and workload.
- [ ] Assign ready work only: Verify supplier readiness for inbound work and checked/ready DCOs for outbound work.
- [ ] Confirm the assignment: Check person, phone, vehicle, route, PO/SO list and stops. Assignment and physical goods handover are separate events.
- [ ] Check collection responsibility: Compare the SO collector with delivery cash responsibility. Resolve differences through an SM-authorised transfer.
- [ ] Confirm acceptance: Verify that the agent accepted the correct task and that App/WhatsApp case ownership is clear.
- [ ] Follow up delays: Do not reset order age through a status note. Standard delivery is 8 working hours; exclude 7 PM-11 AM IST and change age bands every 2 working hours after standard.
- [ ] Escalate exceptions: Send shop closure, returned goods, vehicle and route issues to SM with proof. Record retry time and custodian.
- [ ] Control transfers: Use the authorised module, reason and current version. Reject stale actions from the former owner.
- [ ] Check route completion: Reconcile every SO outcome, remaining goods, warehouse return and cash/payment owner before requesting closure.

**HOLD / STOP:** Do not silently transfer or close a case whose goods or cash owner is unclear.
**Evidence / handover:** Assignment acceptance, DCO/route list, authorised transfers and per-stop outcomes.

## Outbound delivery: account for every stop
Role: OUT DELIVERY / DELIVERY
Module: Accept / Pickup / Deliver / Exception

- [ ] Accept your assigned job: Read the DCO/route, customer, quantities, bill and collection responsibility.
- [ ] Check warehouse pickup: Match actual count/condition to the final bill and DCO. Accept custody with proof and resolve shortages before departure.
- [ ] Verify the customer: Confirm party/address and record required arrival, visit time, location and evidence.
- [ ] Record actual acceptance: Record accepted SKU/quantity and customer acknowledgement or required proof. Never mark a closed shop delivered.
- [ ] Report partial refusal: Record returned items, quantities, reasons and photos. Do not exceed the dispatched quantity; collect against the revised bill only after the SM decision.
- [ ] Handle a closed shop: Send a visit report for SM approval. Follow the approved retry or full-return decision while retaining custody of the goods.
- [ ] Collect only if authorised: Check current SO assignment and record exact amount, mode, reference and proof. Follow the collection checklist.
- [ ] Return goods physically: Hand over each SO's goods item by item. Do not clear custody or increase available stock before warehouse acceptance.
- [ ] Finish the route honestly: Record delivery, approved retry or approved return for every stop. Reconcile cash, bank receipts and goods; assign the next owner/deadline to open cases.

**HOLD / STOP:** Do not complete a job with missing acceptance proof, incorrect amounts, unapproved retry/return or unaccounted goods.
**Evidence / handover:** Pickup acknowledgement, per-SO delivery/exception proof, SM decision and goods/cash handover.

## Collection: prove money and custody
Role: COLLECTION PERSON / OUT
Module: Assigned SO / Receipt / Visit / Cash handover

- [ ] Check current assignment: Verify SO/party, authorised collector and current collectible balance. The former collector must not post receipts after transfer.
- [ ] Check the balance: Review advances, submitted receipts, approved revised bills and credit allocations. Do not collect again against an existing submitted receipt.
- [ ] Record actual money: Enter only the amount received and the correct mode: cash, UPI, NEFT/RTGS or cheque.
- [ ] Match bank/UPI evidence: Check payer, amount, destination account, time/reference and proof. A screenshot is not final bank verification.
- [ ] Record cash custody: Count cash/denominations and record payer, SO and time. Submitting a receipt does not move cash to the office or bank.
- [ ] Track cheque realisation: Record cheque details/proof and pending realisation. Do not treat an uncleared cheque as finally verified settlement.
- [ ] Report unpaid visits: Select the assigned SOs and record location, reason, outcome and promised time for SM review. Do not invent a receipt.
- [ ] Obtain cash handover acknowledgement: Count with the office/Accounts receiver and record both people, amount, date/time, acknowledgement and any difference.
- [ ] Reconcile the day: Match route report, per-SO receipts, physical cash, bank proof and goods returns. Keep cases open while required Accounts verification is pending.

**HOLD / STOP:** Do not close settlement with cash differences, missing references, duplicate collection or unacknowledged handover.
**Evidence / handover:** Per-SO receipts, mode-specific evidence, custody register, handover acknowledgement and visit decisions.

## SM: approve only after checking evidence
Role: SALES MANAGER
Module: Team approvals / Collection transfer / Exceptions

- [ ] Review oldest pending work: Review deliveries, collections, amendments and returns using original dates and actual evidence.
- [ ] Decide amendments: Compare original SO, proposed items/quantity/rates/total and reason. Record approval/rejection; do not bypass strict-stock shortage controls.
- [ ] Transfer collection responsibility: Select the collector, record the reason and check the current version. Notify both owners and verify that stale actions are blocked.
- [ ] Decide retry or full return: Check visit proof, agent custody, goods and payment state before recording the retry time or return decision.
- [ ] Review delivery-time returns: Validate refused quantity, reason, original bill/advance and revised collectible balance. Do not create another credit at warehouse receipt.
- [ ] Review later sales returns: Check original SO ownership, eligible remaining quantity, condition and generated note. Approve or reject with a reason.
- [ ] Refer to the warehouse: Send an approved return to the correct warehouse. Approval is not a warehouse receipt or a physical quantity check.
- [ ] Resolve discrepancies: Require correction/rejection and an owner for missing goods/cash, wrong quantities or condition. Do not silently alter counts.
- [ ] Sign off open work: Give every unresolved case an owner, next action and deadline. Obtain business owner/Accounts approval for legacy migration and opening exceptions.

**HOLD / STOP:** Do not approve unclear evidence or financial impact. SM approval does not replace Accounts verification or warehouse counting.
**Evidence / handover:** Versioned decision, original SO, quantity/amount comparison, reason, notifications and receiving reference.

## Returns: quantity, stock and financial resolution
Role: SALES / DELIVERY / SM / WAREHOUSE / ACCOUNTS
Module: Sales return / Partial or full / Credit and refund

- [ ] Select the original SO: Find an own/assigned SO by number or party. Select each item and choose All remaining or Enter quantity.
- [ ] Apply the quantity cap: Eligible quantity = sold - already received returns - active pending requests. Example: sold 20, received 2, pending 3 means a maximum return of 15.
- [ ] Record condition and evidence: Record Normal, Expired or Damage with exact quantity, reason and proof. Do not place mixed-condition returns into unlabelled normal stock.
- [ ] Obtain SM approval first: Send the request to SM and then to the warehouse. Approval must not increase available stock.
- [ ] Inspect physical receipt: Warehouse checks actual quantity and condition. Requester/agent retains custody until acceptance; record discrepancies instead of accepting missing goods.
- [ ] Verify the stock result: Normal accepted goods increase usable stock. Expired/damaged accepted goods increase tagged blocked stock. Retrying the same request must not credit stock twice.
- [ ] Avoid duplicate delivery-time credit: If refusal already caused an approved revised bill, warehouse receipt must not create a second credit/refund.
- [ ] Resolve the later-return finance gap: The current generic return receipt updates stock but does not automatically adjust invoice/ledger/credit/refund. Require completed financial linkage or an approved linked Accounts adjustment before financial closure.
- [ ] Control credit and refund: Accounts verifies the source bill, eligible amount, prior allocations and payouts. Require approval, actual refund proof and final verification; never both offset and refund the same credit.

**HOLD / STOP:** Return received does not mean refund paid. Stock receipt, customer credit and actual bank/cash refund are separate records.
**Evidence / handover:** Original SO, request, SM decision, warehouse count/category acceptance and linked financial resolution.

## Accounts: verify, reconcile, then close
Role: ACCOUNTS
Module: Supplier payment / Receipt / Credit / Refund / Ledger

- [ ] Validate opening books: Match signed bank/cash, agent cash, customer/supplier dues, advances, credits and pending receipts/refunds to the cutover register. Old dues are not new sales.
- [ ] Verify supplier payouts: Check supplier/PO, approval, amount due, beneficiary, advance adjustment and duplicate reference before recording actual payment.
- [ ] Verify customer receipts: Match SO/customer, amount, mode, reference/time and evidence to real bank/cash records. Do not blindly verify submitted receipts.
- [ ] Accept cash physically: Match collector cash, office acknowledgement and count. Record shortages/excess, owner and escalation.
- [ ] Separate submitted and verified: Submitted receipts may reserve/reduce the operational collectible balance. Track unverified amounts separately; only verified eligible excess is spendable credit.
- [ ] Control credit allocation: Check original bill, approved adjustment, already used credit and pending refunds. Do not allocate or refund an amount twice.
- [ ] Control refunds: Reserve eligible verified credit, obtain approval, record actual payout/reference/proof and complete verification. Approved is not paid.
- [ ] Check return adjustments: Distinguish a revised delivery-time bill from a later generic return. Link authorised financial adjustments; a stock-only handover is not settlement.
- [ ] Close after reconciliation: Match bank statement, cash, supplier/customer ledger, pending/disputed balances and documents. Retain an audit trail for reversals and corrections.

**HOLD / STOP:** WhatsApp SETTLE currently records a summary/reset marker; it does not itself accept cash, match bank transactions or verify receipts.
**Evidence / handover:** Bank/cash evidence, verifier/time, linked adjustments, refund trail and reconciled ledger.

## Analyst and audit: independent daily checks
Role: DATA ANALYST + SUPERVISOR
Module: Reports / Error log / Variance / Audit trail

- [ ] Check the cutover boundary: Verify flow identity and approved openings on every report. Do not count legacy carry-forward as new transaction turnover.
- [ ] Reconcile warehouse goods: Opening physical stock + accepted inward + accepted returns - physical outward +/- approved adjustments = closing physical stock. Reconcile usable and blocked categories separately.
- [ ] Reconcile availability: Match usable stock and active reserved/booked commitments to available-to-book. A reservation is neither another physical pile nor another dispatch.
- [ ] Reconcile agent custody: Opening agent goods + pickups/customer returns - customer deliveries - warehouse-accepted returns = closing agent goods. Link every balance to SO/DCO.
- [ ] Reconcile actual money: Opening bank/cash + actual inflows - actual outflows = closing bank/cash. Separate office, bank and agent cash; an internal handover is not new income.
- [ ] Reconcile AR/AP and advances: Match approved opening, valid bills/adjustments and allocated settlements to Accounts. Keep schedules of unverified receipts, advances, credits and refunds.
- [ ] Trace the audit chain: Trace PO/SO through receipt/dispatch, delivery/return and money resolution. Retain actor, time, reason and version for edits and transfers.
- [ ] Review system errors: Record error ID, user, screen/reference, business impact, owner, fix and re-test. Reviewing an error does not complete the failed business action.
- [ ] Maintain the exception register: Keep missing documents, duplicates, stale holds, stock/cash variances, overdue cases and unverified receipts open with an owner and deadline.

**HOLD / STOP:** Do not hide a variance by changing a report total. Trace the source transaction and authorised correction.
**Evidence / handover:** Daily stock, custody, cash and ledger reconciliations, variance register and reviewed error IDs.

## WhatsApp, marketing and special prices
Role: WHATSAPP ADMIN + SM + MARKETING
Module: Messages / Offers / Promotions / Channel control

- [ ] Check the audience: Verify retailer/staff mapping, owner, current mobile and warehouse scope. Do not send another party's order/payment details.
- [ ] Approve commercial offers: Verify product/variant, special rate/discount, minimum quantity, validity and target salesperson/retailer. Match the message to final order pricing rules.
- [ ] Do not promise unreserved stock: An offer or price notification is not a reservation. Validate real availability at final cart/SO booking.
- [ ] Respect the case lock: Check active App/WhatsApp ownership for each SO/DCO/collection case. Do not repeat the same action concurrently in the other channel.
- [ ] Record a controlled takeover: Require authorisation, reason, current version and actor/time. Preserve history, stock movements, custody, receipts and proof.
- [ ] Resolve delivery failures: Review failed messages, assign an owner and record retry/manual contact evidence. A sent message is not customer acceptance or goods delivery.
- [ ] Track open cases: Assign an owner and deadline to unconfirmed orders, retailer acceptance, unanswered approvals and financial follow-up.
- [ ] Retain campaign evidence: Keep approved version, audience, time and results. Campaign success or SETTLE is not stock/payment reconciliation.
- [ ] Control configuration changes: Require an authorised Admin, reasoned audit and controlled test for templates, sender mapping, prices and access changes.

**HOLD / STOP:** Do not send or act with a wrong recipient, stale case version, conflicting channel owner or unapproved commercial rule.
**Evidence / handover:** Approved campaign/rate, recipient mapping, case version, message results and failure-resolution references.

## Genesis operators: keep GP records separate
Role: GENESIS OPERATORS + GENESIS ADMIN
Module: GP dataset / Scan / DCO / Export / History

- [ ] Maintain separate books: Keep Genesis/GP datasets, quantities and DCOs separate from B2B operational books. Shared authentication does not mean shared stock.
- [ ] Validate the dataset: Admin verifies dataset/version, barcode, article, MRP/RSP and closing quantity against the source. Do not upload an incorrect or duplicate opening.
- [ ] Use your own identity: Start the DCO with your operator login and destination market. Confirm context before switching markets or customers.
- [ ] Check each scan: Verify exact barcode/article/unit and quantity. Repeated scans may add to the same item; physically recount the final list.
- [ ] Check available GP stock: Do not finalise more than available GP stock. Distinguish draft/hold effects from final dispatch effects.
- [ ] Review before finalisation: Check destination, lines, quantities, totals and remarks. If saving is uncertain, retry the same draft instead of creating another DCO.
- [ ] Verify proof and export: Retain DCO, creator/time, destination, goods and dispatch acknowledgement. Preview export format and totals before using the destination system.
- [ ] Retain correction history: Use authorised correction/history; do not silently overwrite or delete final records. Link the original DCO and correction.
- [ ] Reconcile GP separately: Match operator drafts, final DCOs, remaining goods, exports and variances. Do not automatically import GP archives or unresolved B2B history into new B2B openings.

**HOLD / STOP:** Do not finalise or export with the wrong dataset, barcode mismatch, excess quantity, uncertain save or incorrect destination.
**Evidence / handover:** Approved GP dataset/version, operator identity, final DCO, dispatch acknowledgement, export and correction history.

## Daily closing: nobody skips a handover
Role: EVERY ROLE + SHIFT SUPERVISOR
Module: End-of-day handover / Open work

- [ ] Purchaser: Hand over pending supplier receipts, missing invoices, payment requests and purchase-return differences to named owners.
- [ ] Inward delivery: Match picked, warehouse-accepted and remaining transit quantities; confirm location and custodian.
- [ ] Warehouse: Reconcile receipts, handovers, normal returns, blocked stock, reserved/booked balances and physical variances.
- [ ] Sales S1-S4: Check own booked/amended/cancelled orders, advance evidence, collector tags and pending returns.
- [ ] Delivery and collection: Report every SO outcome, goods returned, actual cash, bank receipts, promises and office handovers.
- [ ] SM and Delivery Manager: Assign owners and deadlines to pending approvals, retry/return decisions, collection transfers and late routes.
- [ ] Accounts: Sign off bank/cash matching, unverified receipts, AR/AP, credits/refunds, cash custody and financial adjustments.
- [ ] Analyst and Admin: Review exceptions/errors and verify the backup/checkpoint. Every unresolved item needs an owner and next review time.
- [ ] Supervisor: Review the complete closing pack. Carry open work forward honestly; never use false completion statuses to cover missing evidence.

**HOLD / STOP:** Pending work is allowed. Missing owner, custody, quantity/amount, reason or next action is not allowed.
**Evidence / handover:** Date/shift, role acknowledgements, stock/cash/ledger checks, pending-case register and supervisor sign-off.

## Go-live permission: mandatory release gates
Role: BUSINESS OWNER + ADMIN + SM + ACCOUNTS + WAREHOUSE
Module: Readiness / Rehearsal / Final approval

- [ ] Legacy separation gate: Implement and test the cutover timestamp, flow identity, permissions and carry-forward mapping. This document does not execute separation.
- [ ] Opening gate: Approve signed physical counts, opening stock, bank/cash, customer/supplier dues, advances, credits, custody and pending refunds.
- [ ] Old-holds gate: Document treatment of all old commitments, holds and in-flight goods. No blind release or bulk status rewrite.
- [ ] Strict-stock gate: After opening approval, enable and verify STOCK_STRICT_MODE. Test concurrent booking, SO amendments and attempted use of old SM approvals against shortages.
- [ ] Return-finance gate: Complete/test later-return invoice/credit/refund linkage or approve a controlled Accounts adjustment process with linked references. Do not financially close a stock-only receipt.
- [ ] Cash-verification gate: Enforce/test actual cash handover, bank matching and receipt verification for App and WhatsApp. SETTLE alone must not replace financial verification.
- [ ] Role and channel gate: Test every active role, wrong-owner/warehouse rejection, per-case locks, takeover, stale buttons and duplicate retries.
- [ ] Rehearsal gate: Use separate test data for normal sale, partial inward, shortage, mixed-condition return, closed-shop retry/full return, partial collection, collector transfer, refund and network retry.
- [ ] Final release: Require stock/money conservation, training acknowledgement, rollout/fallback owner and written approval. Record the deployed version and approved cutover time.

**HOLD / STOP:** As of 29 Nov 2026, this PDF does not approve or execute separation/opening/strict cutover. Later-return finance and WhatsApp cash-settlement controls still require explicit completion and verification.
**Evidence / handover:** Approved cutover IST, deployed version, rehearsal IDs, zero open release blockers and named approver signatures.

