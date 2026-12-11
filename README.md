# PeopleDesk v3.5 — Worker & Leave Management

## v3.5 updates
- Every Card Number entry field and search field (Worker, Status, Leave Token, Worker search, and History search) converts typed or pasted text to uppercase immediately.
- Removed the Employee Leave Record heading from each Leave Token.
- Deleting a worker requires confirmation and permanently deletes all matching `leaveEntries` records before deleting the employee document.
- Rebuilt the visual styling with a premium dark sidebar, refined blue/teal palette, polished dashboard cards, modern tables and forms, and responsive mobile navigation.
- Firebase configuration, authentication, Firestore collection names, and existing worker/leave document fields are retained.

## Existing behavior
- Worker form supports name, card number, designation, section, line and join date.
- Status Card Number auto-fills known worker details.
- Section Swing / Sewing / সুইং enables the Line selector.
- Leave Token lists all workers by default, supports Card Number search, and lets the user choose a year. Available years are derived from matching leave records; daily entries are accumulated by month.
- History supports search, status filtering and editing.
- Settings control company/factory name, tokens per page, and tokens per row.

## Firebase setup
Firebase config remains unchanged. Required collections: `admins`, `employees`, `leaveEntries`. Admin doc `admins/{AUTH_UID}` must have role string `admin` and enabled boolean `true`. Publish included `firestore.rules`. Run through VS Code Live Server or `python -m http.server 8000`, then open http://localhost:8000.

## Important deletion note
When a worker is deleted, all leave records whose `employeeCode` matches that worker's Card Number are permanently deleted. Confirm the prompt carefully; this action cannot be undone.


## Calendar-year retention (v3.7)
- Leave Token always displays the current calendar year automatically; no manual year selection.
- On admin data load, leave entries ending before January 1 of the current calendar year are permanently deleted.
- Entries spanning the year boundary are retained only from January 1 of the current year onward; their startDate and totalDays are adjusted.
- This cleanup is automatic and irreversible. It requires Firestore rules to permit the signed-in admin to delete/update leaveEntries.
