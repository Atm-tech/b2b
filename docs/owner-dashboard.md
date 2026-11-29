# Owner dashboard

The `Owner` role has a separate read-only screen with Home, Purchase, Sales,
Delays and Role performance in its bottom navigation. Missing `master` accounts
are created at API startup with display name `MASTER` and initial password
`1234`. Existing accounts and passwords are never overwritten by this seed.

Purchase and sales totals count grouped, non-cancelled orders created in the
selected IST date range. UAT products are excluded. Verified receipt totals use
receipt creation dates and current verification status. Current outstanding work
and delays span all dates, including older orders. Delay age uses the existing
11 AM–7 PM IST working clock, with an eight-hour standard and two-hour colour
steps thereafter.

Reports return ten rows per page. Performance shows recorded activity counts,
units and values by role/person; it does not invent a performance score. Work
without recorded individual attribution is labelled as team work.

The API denies Owner tokens access to operational/admin endpoints, including
direct URLs. Only the owner report and logout are allowed. Login returns an
empty operational snapshot. The owner screen performs no business mutations.
