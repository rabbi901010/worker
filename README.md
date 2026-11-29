
# Worker Leave Management — Leave Token

React + TypeScript + Vite + Firebase Authentication + Cloud Firestore starter.

## Included
- Admin-only email/password sign-in (UID allowlist)
- Employee records keyed by card number
- Add monthly CL / SL / A day totals
- Search multiple card numbers (comma, spaces, or new lines)
- Separate Jan–Dec CL / SL / A table per employee on one page
- Year selector, CL/SL remaining balance, print / Save as PDF
- Bengali / English UI toggle
- Firestore rules and composite indexes

## Leave policy
- CL (Casual Leave): 10 days per calendar year
- SL (Sick Leave): 14 days per calendar year
- A (Absent): no quota; every absent day is recorded as A
- Calendar year: January–December
- Carry forward: disabled

## 1. Install
```bash
npm install
```

## 2. Configure Firebase
Copy `.env.example` to `.env.local` and fill in the Firebase Web App configuration values and the Admin Auth UID.

Do not commit `.env.local`. The Firebase web API key is not an authorization secret; Firestore Rules are the actual data access boundary.

## 3. Create the Admin account
In Firebase Console → Authentication → Sign-in method, enable Email/Password.
Create your own Admin user in Authentication → Users.
Copy that user's UID into `VITE_ADMIN_UID` in `.env.local`.

The UID must also be copied into `firestore.rules`, replacing `REPLACE_WITH_YOUR_ADMIN_UID`.
Deploy the rules. Do not rely on the client-side UID check alone.

## 4. Create Firestore
Create a Cloud Firestore database in the same Firebase project.
Deploy `firestore.rules` and `firestore.indexes.json` (Firebase CLI instructions below).

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,firestore:indexes
```

If you do not already have `firebase.json`, create:
```json
{
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  }
}
```

## 5. Run
```bash
npm run dev
```

## Firestore data model

### employees/{cardNumber}
```json
{
  "cardNumber": "68253",
  "name": "Employee Name",
  "section": "Sewing-O"
}
```

### leave_records/{cardNumber_year_month_type}
```json
{
  "cardNumber": "68253",
  "year": 2026,
  "month": 1,
  "type": "CL",
  "days": 1
}
```

`month` is 1–12. `days` is the number of days assigned to that type for that employee and month. Repeated saves to the same card/year/month/type add to the existing monthly value.

## Important operating notes
- The current data-entry form records monthly day totals. Enter the number of days for each month/type; it does not infer workdays from date ranges.
- Confirm your company's policy for half-days, weekends, public holidays, and how leave spanning months is allocated before using this as a payroll/legal source.
- The client checks the CL/SL quota before saving, but production-grade quota enforcement should also be implemented in a trusted Cloud Function/transaction to prevent concurrent writes from exceeding the quota.
- Back up Firestore regularly and restrict Firebase project owner access.
- Search accepts more than 30 cards by splitting Firestore `in` queries into batches of 30.
- Employee documents must be added before leave records for the employee to display a name and section. If no employee profile exists, the card still appears with “Employee not found”.

