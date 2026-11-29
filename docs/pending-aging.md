# Pending deliveries and payments

Queues show pending work first, oldest original order first. Delivery dockets use the earliest linked PO/SO date; a new docket, status update or collection transfer does not restart the age. Unverified payment receipts use their own submission/creation date in Accounts. Completed records do not get overdue aging colors.

The working clock runs every day from 11:00 AM to 7:00 PM in Asia/Kolkata. Overnight time is excluded. One standard delivery day means eight working hours. No holiday calendar is assumed.

- Up to eight working hours: green.
- Over eight hours: yellow, changing at ten hours.
- Twelve hours onward: red shades, deepening every two working hours, capped at the darkest red at twenty-two hours. The numeric age continues increasing.

The visible clock refreshes every thirty seconds and when the window regains focus. Invalid/missing timestamps are explicitly marked unavailable. Colors show operational age; existing delivery status, follow-up promise dates, payment verification, escalation rules and financial permissions remain separate.

Coverage: Sales/SM status, warehouse inbound/outbound queues, delivery assignment/tracking/control, collection assignments, retailer collection follow-ups, sales/purchase payment trackers and Accounts verification queues. Queues paginate rather than dropping everything after twelve records.

Checks: working-hour boundary/unit tests, collection desk component test, shared pagination tests, local PostgreSQL assignment/transfer integration and retailer finance integration; API and web builds. This change does not deploy production or modify live stock/payments.
