# Local staff account design

This is an isolated design prototype, not a migration of live users or orders.
Do not publish or deploy it until the account and role design is approved.

Start from the repository root:

```powershell
npm run build -w packages/domain
npm run dev:staff-design
```

Open http://127.0.0.1:5174/staff-design. The separate API binds to
127.0.0.1:8091. It does not import the operational database module, load database
environment variables, or connect to PostgreSQL. The frontend route is enabled
only in the staff-design development mode; production builds cannot open it.

The identity switcher simulates separate accounts for review. It is deliberately
not password authentication and must not be exposed as production login.

## Initial account plan

- `sales`: master Sales preview for AMAR SINGH BORILE.
- Separate Sales previews for ASHISH SINGH GAUR, GAURAV OJHA and SACHIN SAHU.
- All 13 roster members are recorded; non-sales assignments remain pending.
- Purchaser identities can be added explicitly from the master account's team
  plan. No purchaser or Purchase master is assumed from the roster.
- Individuals see their own area's entries. The master Sales identity monitors
  all Sales entries and may amend them in this provisional design.

Production IDs and historical ownership have not been reassigned. The local
`SO-LOCAL-*` and `PO-LOCAL-*` references are samples, not a new live numbering rule.

## Attribution

The server session supplies creator/editor account ID, staff ID, username and
name. Incoming creator/owner/time stamps are ignored. Creation time and ownership
remain unchanged when the master edits someone else's entry. Each save records
server UTC time, displayed in IST, separately from the entered business date.
History retains before/after values and stale revisions are rejected.

Local data persists in `.local/staff-design/workspace.json`, ignored by Git.
Preview tokens are in memory and expire on service restart. No real login
credentials or operational orders are copied into this file.

## Decisions still open

Purchaser assignments, Purchase master, final role permissions, approval flows,
whether a master may edit or only monitor, password/onboarding policy, and how to
attribute legacy shared-account entries. Do not guess historical authors: those
need to remain legacy/unassigned until there is evidence.
