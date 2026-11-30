# Worker Leave Management (fresh project)

React + TypeScript + Vite + Firebase Authentication + Cloud Firestore. GitHub Pages deployment is configured for repository `/worker/`.

## Run locally
1. Install Node.js 20+.
2. Copy `.env.example` to `.env` and fill in the Firebase web app values and administrator UID.
3. Run `npm install` then `npm run dev`.

## GitHub deployment
Upload the project contents to the `main` (or `master`) branch of the `rabbi901010/worker` repository. In GitHub repository Settings → Secrets and variables → Actions, add these repository secrets:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_ADMIN_UID`

In Settings → Pages, set Source to **GitHub Actions**. The workflow builds and deploys automatically on push.

## Firestore structure
- `employees/{autoId}`: `cardNumber`, `name`, `section`, `createdAt`
- `leave_records/{autoId}`: `employeeId`, `cardNumber`, `year`, `month` (1–12), `type` (`CL`, `SL`, `A`), `days`, `createdAt`

Set Firestore rules so only the configured administrator UID can read/write these collections. Example (replace the UID):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() { return request.auth != null && request.auth.uid == 'YOUR_ADMIN_UID'; }
    match /employees/{id} { allow read, write: if isAdmin(); }
    match /leave_records/{id} { allow read, write: if isAdmin(); }
  }
}
```

CL quota is 10 days per employee per selected year; SL quota is 14 days. A (absence) is tracked separately without a quota. This first version supports adding employee records and leave entries; it intentionally avoids destructive edit/delete actions.
