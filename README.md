# PeopleDesk — Attendance Management

বাংলা/ইংরেজি মিশ্র Professional HR Dashboard — Admin/HR সবার দৈনিক হাজিরা এন্ট্রি করবেন।

## Features

- Firebase Email/Password Admin login ও password reset
- Employee add/edit, search এবং active/inactive control
- তারিখ নির্বাচন করে Present, Absent, Leave, Holiday, Weekly Off এন্ট্রি
- একই কর্মী ও তারিখে একটিমাত্র attendance record; পুনরায় save করলে update
- Dashboard-এ আজকের summary
- মাসভিত্তিক কর্মী-অনুযায়ী উপস্থিতি/ছুটির রিপোর্ট
- Excel-এ খোলার উপযোগী UTF-8 CSV export
- Responsive layout

## আপনার Firebase project-এ সংযোগ

এই project-এ আপনার দেওয়া Firebase Web App config আগে থেকেই `firebase-config.js`-এ বসানো আছে (`worker-leave`)। Firebase web config browser-এ ব্যবহারের জন্য তৈরি; নিরাপত্তা Firestore Rules দিয়ে enforce করা হয়েছে। **কখনো Service Account JSON বা Admin SDK private key এখানে দেবেন না।**

### 1) Authentication চালু করুন

1. Firebase Console → **Authentication** → **Sign-in method** খুলুন।
2. **Email/Password** provider Enable করে Save করুন।
3. Authentication → **Users**-এ Admin-এর email/password user তৈরি করা আছে কি না নিশ্চিত করুন। স্ক্রিনশটে যে user দেখানো ছিল তার UID-টি নিচে ব্যবহার করা হয়েছে।
4. Authentication → **Settings / Authorized domains**-এ আপনার GitHub Pages domain যোগ করুন, যেমন `your-github-name.github.io`। Local test করলে `localhost`-ও রাখুন।

### 2) Firestore Rules publish করুন

1. Firebase Console → **Firestore Database** → **Rules** খুলুন।
2. এই repository-র `firestore.rules` ফাইলের সম্পূর্ণ code Rules editor-এ paste করুন।
3. **Publish** চাপুন।

Rules-এ শুধু `admins/{uid}` allow-list-এ থাকা এবং `role == "admin"`, `enabled == true` এমন signed-in user কর্মী ও attendance data পড়তে/লিখতে পারবেন। অন্য সব path বন্ধ। Firebase Rules-ই আসল security boundary; শুধু UI login নিরাপত্তার জন্য যথেষ্ট নয়।

### 3) আপনার UID-কে Admin হিসেবে allow-list করুন

1. Firestore Database → **Data** tab → **Start collection** চাপুন।
2. Collection ID দিন: `admins`
3. Document ID হিসেবে Firebase Authentication → Users থেকে কপি করা Admin-এর সম্পূর্ণ UID দিন (Auto-ID নয়)।
4. এই fields যোগ করুন:
   - `role` — type **string**, value `admin`
   - `enabled` — type **boolean**, value `true`
5. Save করুন।

`admins` collection-এ এই marker document শুধু Firebase Console/privileged admin tooling দিয়ে তৈরি বা পরিবর্তন করবেন। ওয়েবসাইট থেকে কোনো user নিজের admin role দিতে পারবে না। অন্য HR user যোগ করতে হলে প্রথমে Authentication-এ user তৈরি করে, তার UID দিয়ে একইভাবে `admins/{uid}` document তৈরি করুন। কাউকে access থেকে সরাতে `enabled`-কে `false` করুন বা marker document সরিয়ে দিন।

### 4) GitHub-এ upload ও GitHub Pages চালু করুন

1. GitHub-এ একটি নতুন repository তৈরি করুন, যেমন `attendance-hr-dashboard`।
2. এই folder-এর **ভেতরের সব ফাইল ও `.gitignore`** repository-র root-এ upload করুন। `index.html` যেন repository root-এ থাকে।
3. GitHub repository → **Settings** → **Pages** খুলুন।
4. **Build and deployment**-এ Source হিসেবে **Deploy from a branch** নির্বাচন করুন। Branch `main`, folder `/ (root)` নির্বাচন করে Save করুন।
5. GitHub যে Pages URL দেখাবে সেটি খুলুন। প্রথম deploy শেষ হলে কয়েক মিনিটের মধ্যে সাইট live হবে।
6. সেই URL-এর host, যেমন `your-github-name.github.io`, Firebase Authentication-এর Authorized domains-এ যোগ করা আছে কি না আবার যাচাই করুন।

### 5) প্রথমবার login ও smoke test

1. Website URL খুলে Authentication-এ তৈরি করা Admin email/password দিয়ে sign in করুন।
2. Employees → Add employee দিয়ে ১–২টি test employee যোগ করুন।
3. Attendance-এ তারিখ নির্বাচন করে status দিয়ে Save করুন।
4. Dashboard ও Reports-এ তথ্য এসেছে কি না এবং Export CSV কাজ করছে কি না পরীক্ষা করুন।
5. সব ঠিক হলে আসল কর্মীদের তথ্য যোগ করুন।

## Local preview

Browser ES modules ব্যবহৃত হওয়ায় `index.html`-কে সরাসরি `file://` দিয়ে না খুলে local web server ব্যবহার করুন। Python থাকলে project folder-এ terminal খুলে চালান:

```bash
python -m http.server 8000
```

তারপর `http://localhost:8000` খুলুন। Firebase Authentication authorized domains-এ `localhost` থাকতে হবে।

## Firestore data model

- `admins/{uid}`: `role`, `enabled` — admin allow-list marker
- `employees/{EMPLOYEE_ID}`: `employeeCode`, `name`, `department`, `designation`, `joiningDate`, `active`, timestamps
- `attendance/{encodedEmployeeId_date}`: `employeeCode`, `employeeName`, `department`, `date` (`YYYY-MM-DD`), `status`, `remarks`, `updatedBy`, `updatedAt`

## Notes

- `Holiday` ও `Weekly Off` attendance report-এ আলাদা দেখায়; attendance percentage-এর denominator-এ শুধু Present + Absent + Leave ধরা হয়।
- Employee-কে Delete না করে Deactivate করা হয়, যাতে পুরোনো রিপোর্ট অক্ষত থাকে।
- Firestore-এর usage/quotas Firebase Console-এ পর্যবেক্ষণ করুন।
- CSV export-এ spreadsheet formula injection কমাতে formula-সদৃশ cell prefix করা হয়।
- এই starter-এ automated punch-in/out, biometric device sync, payroll calculation বা leave approval workflow নেই।

## Official documentation

- Firebase Web setup: https://firebase.google.com/docs/web/setup
- Firebase Auth: https://firebase.google.com/docs/auth/web/start
- Firestore Security Rules: https://firebase.google.com/docs/firestore/security/get-started
- GitHub Pages: https://docs.github.com/pages
