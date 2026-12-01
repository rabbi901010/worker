# PeopleDesk — Employee Leave Register

এই সংস্করণটি শুধু কর্মচারীর **Casual Leave (CL)**, **Medical/Sick Leave (SL)** এবং **Absent (A)** হিসাব রাখার জন্য সরল করা হয়েছে।

## ফিচার
- Admin email/password login (Firebase Authentication)
- Card Number, কর্মচারীর নাম, Section ও Line সংরক্ষণ
- নিজে CL / SL / A এন্ট্রি করা; একই কর্মী, বছর, মাস ও কোডের এন্ট্রি যোগ হয়ে মোট দিন দেখায়
- কমা, স্পেস বা নতুন লাইনে একাধিক Card Number সার্চ
- মাসভিত্তিক Jan–Dec এবং CL / SL / A total রিপোর্ট
- A4 Landscape প্রিন্ট ও Save as PDF; একাধিক কর্মীর রিপোর্ট পাশাপাশি
- Firebase Firestore-এ তথ্য সংরক্ষণ

## Firebase setup
1. `firebase-config.js`-এ আপনার Firebase Web App config দিন (বর্তমান প্রজেক্টের config রাখা হয়েছে)।
2. Firebase Authentication থেকে Email/Password provider চালু করুন এবং Admin user তৈরি করুন।
3. Firestore-এ `admins/{ADMIN_UID}` document তৈরি করুন; fields: `role: "admin"`, `enabled: true`।
4. `firestore.rules` Firebase Console-এ Publish করুন।
5. `index.html`, `app.js`, `styles.css`, `firebase-config.js` static hosting (যেমন GitHub Pages) এ deploy করুন। ES modules ব্যবহারের কারণে `file://` দিয়ে নয়, hosting/server দিয়ে খুলুন।

## Firestore collections
- `employees/{URL_ENCODED_CARD_NUMBER}`: `employeeCode`, `name`, `section`, `line`, `active`
- `attendance/{generated_leave_id}`: `employeeCode`, `employeeName`, `section`, `line`, `year`, `month` (1–12), `code` (CL/SL/A), `count`

আগের Attendance Management সংস্করণের employee documents থাকলে `employeeCode`, `name` এবং `department` থাকলেই তালিকায় দেখাবে; department-কে Section হিসেবে দেখানো হবে। নতুন এন্ট্রি উপরের leave record schema-তে জমা হবে।

## গুরুত্বপূর্ণ
- এটি Admin-only client app; Firestore Security Rules-এ Admin allow-list যাচাই হয়।
- এই সংস্করণে দৈনিক হাজিরা, Present, Holiday, Weekly Off, Payroll বা অন্যান্য HR ফিচার নেই।
