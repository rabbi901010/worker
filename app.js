import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, collection, setDoc,
  query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const CODE_LABEL = { CL: "পারিবারিক ছুটি", SL: "মেডিকেল ছুটি", A: "অনুপস্থিত" };
const CODE_CLASS = { CL: "cl", SL: "sl", A: "absent" };
let auth, db, currentUser;
let employees = [];
let currentTab = "entry";
let lastReport = [];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(value) {
  if (!value) return "—";
  const [y, m, d] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", year: "numeric" }).format(new Date(y, m - 1, d));
}
function bn(value) { return new Intl.NumberFormat("bn-BD").format(Number(value || 0)); }
function cleanCard(value) { return String(value || "").trim().toUpperCase(); }
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function notify(message, kind = "success") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  $("#toast-region").append(el);
  setTimeout(() => el.remove(), 3500);
}
function errorText(error) {
  const map = {
    "auth/invalid-credential": "ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
    "auth/too-many-requests": "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
    "auth/network-request-failed": "ইন্টারনেট সংযোগ পরীক্ষা করুন।",
    "permission-denied": "Firebase অনুমতি দেয়নি। Admin UID ও Firestore Rules পরীক্ষা করুন।",
    "unavailable": "Firebase-এ সংযোগ করা যাচ্ছে না। পরে চেষ্টা করুন।"
  };
  return map[error?.code] || error?.message || "কাজটি সম্পন্ন করা যায়নি।";
}
function setBusy(button, busy, label = "অপেক্ষা করুন…") {
  if (!button) return;
  if (busy) { button.dataset.label = button.innerHTML; button.disabled = true; button.textContent = label; }
  else { button.disabled = false; button.innerHTML = button.dataset.label || button.innerHTML; }
}
async function loadEmployees() {
  const snap = await getDocs(collection(db, "employees"));
  employees = snap.docs.map(d => {
    const data = d.data();
    const cardNo = cleanCard(data.employeeCode || data.cardNo || d.id);
    return { id: d.id, ...data, cardNo, name: data.name || data.employeeName || "নাম দেওয়া হয়নি" };
  }).filter(e => e.cardNo).sort((a, b) => a.cardNo.localeCompare(b.cardNo));
  return employees;
}
function employeeByCard(cardNo) { return employees.find(e => e.cardNo === cleanCard(cardNo)); }
function showApp() {
  $("#login-view").hidden = true;
  $("#app-view").hidden = false;
  $("#admin-label").textContent = currentUser?.displayName || currentUser?.email || "Admin";
  switchTab("entry");
}
function showLogin(message = "") {
  $("#login-view").hidden = false;
  $("#app-view").hidden = true;
  $("#login-error").textContent = message;
}
function switchTab(tab) {
  currentTab = tab;
  $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "entry") renderEntry();
  if (tab === "employees") renderEmployees();
  if (tab === "report") renderReport();
}

async function renderEntry() {
  const root = $("#page-content");
  root.innerHTML = `<div class="loading">কর্মীর তালিকা লোড হচ্ছে…</div>`;
  try { await loadEmployees(); }
  catch (e) { root.innerHTML = `<div class="notice error">${escapeHtml(errorText(e))}</div>`; return; }
  root.innerHTML = `
    <div class="page-title"><div><div class="eyebrow">MANUAL ENTRY</div><h1>ছুটি / অনুপস্থিতি এন্ট্রি</h1><p>যে কর্মী CL, SL বা A হবে, তার কার্ড নম্বর ও তারিখ দিয়ে রেকর্ড করুন।</p></div></div>
    <div class="content-grid">
      <section class="panel entry-panel">
        <h2>নতুন রেকর্ড দিন</h2>
        <p class="panel-sub">একটি কর্মীর জন্য একটি তারিখে একটি স্ট্যাটাস থাকবে। একই দিনে আবার Save করলে আগের রেকর্ডটি আপডেট হবে।</p>
        <form id="entry-form" class="form-grid">
          <label class="full">কর্মীর কার্ড নম্বর <input id="entry-card" required maxlength="40" placeholder="যেমন: OPT68253" autocomplete="off"></label>
          <div id="entry-employee-info" class="employee-lookup full muted-box">কার্ড নম্বর লিখলে কর্মীর নাম এখানে দেখাবে।</div>
          <label>তারিখ <input id="entry-date" type="date" value="${todayKey()}" required></label>
          <label>স্ট্যাটাস
            <select id="entry-code" required>
              <option value="CL">CL — পারিবারিক ছুটি</option>
              <option value="SL">SL — মেডিকেল ছুটি</option>
              <option value="A">A — অনুপস্থিত</option>
            </select>
          </label>
          <label class="full">মন্তব্য (ঐচ্ছিক) <input id="entry-note" maxlength="180" placeholder="প্রয়োজনে সংক্ষিপ্ত মন্তব্য লিখুন"></label>
          <div id="entry-error" class="form-error full" role="alert"></div>
          <div class="full form-actions"><button id="entry-save" class="btn btn-primary" type="submit">রেকর্ড Save করুন</button></div>
        </form>
      </section>
      <aside class="panel guide-panel">
        <h2>স্ট্যাটাস কোড</h2>
        <div class="code-guide"><span class="code-badge cl">CL</span><div><strong>পারিবারিক ছুটি</strong><small>Casual / পারিবারিক ছুটি</small></div></div>
        <div class="code-guide"><span class="code-badge sl">SL</span><div><strong>মেডিকেল ছুটি</strong><small>Sick / Medical Leave</small></div></div>
        <div class="code-guide"><span class="code-badge absent">A</span><div><strong>অনুপস্থিত</strong><small>Absent</small></div></div>
        <div class="notice">কোনো কর্মী তালিকায় না থাকলে আগে <button class="inline-link" type="button" data-goto="employees">কর্মীর তালিকা</button> থেকে কার্ড নম্বর ও নাম যোগ করুন।</div>
      </aside>
    </div>`;
  const cardInput = $("#entry-card");
  const info = $("#entry-employee-info");
  const updateEmployeeInfo = () => {
    const code = cleanCard(cardInput.value);
    const employee = employeeByCard(code);
    info.className = `employee-lookup full ${employee ? "found" : "muted-box"}`;
    info.textContent = employee ? `কর্মী: ${employee.name}  ·  কার্ড: ${employee.cardNo}` : (code ? "এই কার্ড নম্বরের কর্মী পাওয়া যায়নি। আগে কর্মী যোগ করুন।" : "কার্ড নম্বর লিখলে কর্মীর নাম এখানে দেখাবে।");
  };
  cardInput.addEventListener("input", updateEmployeeInfo);
  $("#entry-form").addEventListener("submit", saveLeaveEntry);
  $$('[data-goto="employees"]').forEach(b => b.addEventListener("click", () => switchTab("employees")));
}

async function saveLeaveEntry(event) {
  event.preventDefault();
  const cardNo = cleanCard($("#entry-card").value);
  const date = $("#entry-date").value;
  const status = $("#entry-code").value;
  const remarks = $("#entry-note").value.trim();
  const employee = employeeByCard(cardNo);
  const error = $("#entry-error");
  error.textContent = "";
  if (!/^[A-Z0-9_-]{2,40}$/.test(cardNo)) { error.textContent = "কার্ড নম্বরটি সঠিকভাবে লিখুন।"; return; }
  if (!employee) { error.textContent = "এই কার্ড নম্বর কর্মীর তালিকায় নেই। আগে কর্মীর তালিকায় যোগ করুন।"; return; }
  if (!date) { error.textContent = "তারিখ নির্বাচন করুন।"; return; }
  const button = $("#entry-save");
  setBusy(button, true, "Save হচ্ছে…");
  try {
    const docId = `${encodeURIComponent(cardNo)}_${date}`;
    const ref = doc(db, "attendance", docId);
    const prior = await getDoc(ref);
    await setDoc(ref, {
      employeeCode: cardNo,
      employeeName: employee.name,
      department: employee.department || "",
      date,
      status,
      remarks,
      updatedBy: currentUser.uid,
      updatedAt: serverTimestamp(),
      ...(prior.exists() ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });
    notify(prior.exists() ? "এই তারিখের রেকর্ড আপডেট হয়েছে।" : "ছুটি / অনুপস্থিতির রেকর্ড Save হয়েছে।");
    $("#entry-note").value = "";
    $("#entry-error").textContent = "";
  } catch (e) { error.textContent = errorText(e); }
  finally { setBusy(button, false); }
}

async function renderEmployees() {
  const root = $("#page-content");
  root.innerHTML = `<div class="loading">কর্মীর তালিকা লোড হচ্ছে…</div>`;
  try { await loadEmployees(); }
  catch (e) { root.innerHTML = `<div class="notice error">${escapeHtml(errorText(e))}</div>`; return; }
  const rows = employees.map(e => `<tr><td><strong>${escapeHtml(e.cardNo)}</strong></td><td>${escapeHtml(e.name)}</td><td><button class="btn btn-small btn-outline" type="button" data-edit-card="${escapeHtml(e.cardNo)}">Edit</button></td></tr>`).join("");
  root.innerHTML = `
    <div class="page-title"><div><div class="eyebrow">EMPLOYEE DIRECTORY</div><h1>কর্মীর তালিকা</h1><p>প্রতিটি কর্মীর কার্ড নম্বর ও নাম একবার যোগ করুন।</p></div></div>
    <div class="content-grid employee-grid">
      <section class="panel">
        <h2 id="employee-form-title">কর্মী যোগ করুন</h2>
        <form id="employee-form" class="form-grid">
          <label class="full">কার্ড নম্বর <input id="employee-card" maxlength="40" placeholder="OPT68253" required></label>
          <label class="full">কর্মীর নাম <input id="employee-name" maxlength="100" placeholder="মানিক" required></label>
          <div id="employee-error" class="form-error full" role="alert"></div>
          <div class="full form-actions"><button id="employee-save" class="btn btn-primary" type="submit">কর্মী Save করুন</button><button id="employee-clear" class="btn btn-outline" type="button">Clear</button></div>
        </form>
      </section>
      <section class="panel employee-list-panel">
        <div class="panel-head-row"><div><h2>কর্মীর তালিকা</h2><p class="panel-sub">মোট ${bn(employees.length)} জন</p></div><input id="employee-filter" class="compact-search" type="search" placeholder="কার্ড / নাম খুঁজুন"></div>
        <div class="table-scroll"><table class="simple-table"><thead><tr><th>কার্ড নম্বর</th><th>কর্মীর নাম</th><th></th></tr></thead><tbody id="employee-rows">${rows || `<tr><td colspan="3" class="empty">এখনো কোনো কর্মী যোগ করা হয়নি।</td></tr>`}</tbody></table></div>
      </section>
    </div>`;
  let editing = null;
  const clearForm = () => { editing = null; $("#employee-form").reset(); $("#employee-card").disabled = false; $("#employee-form-title").textContent = "কর্মী যোগ করুন"; $("#employee-save").textContent = "কর্মী Save করুন"; $("#employee-error").textContent = ""; };
  const redrawRows = filter => {
    const filtered = employees.filter(e => `${e.cardNo} ${e.name}`.toLowerCase().includes(filter.toLowerCase()));
    $("#employee-rows").innerHTML = filtered.map(e => `<tr><td><strong>${escapeHtml(e.cardNo)}</strong></td><td>${escapeHtml(e.name)}</td><td><button class="btn btn-small btn-outline" type="button" data-edit-card="${escapeHtml(e.cardNo)}">Edit</button></td></tr>`).join("") || `<tr><td colspan="3" class="empty">কোনো কর্মী পাওয়া যায়নি।</td></tr>`;
  };
  $("#employee-filter").addEventListener("input", e => redrawRows(e.target.value));
  $("#employee-rows").addEventListener("click", e => {
    const button = e.target.closest("[data-edit-card]");
    if (!button) return;
    const emp = employeeByCard(button.dataset.editCard);
    if (!emp) return;
    editing = emp.cardNo;
    $("#employee-card").value = emp.cardNo;
    $("#employee-name").value = emp.name;
    $("#employee-card").disabled = true;
    $("#employee-form-title").textContent = "কর্মীর নাম পরিবর্তন করুন";
    $("#employee-save").textContent = "পরিবর্তন Save করুন";
    $("#employee-name").focus();
  });
  $("#employee-clear").addEventListener("click", clearForm);
  $("#employee-form").addEventListener("submit", async e => {
    e.preventDefault();
    const cardNo = editing || cleanCard($("#employee-card").value);
    const name = $("#employee-name").value.trim();
    const error = $("#employee-error");
    error.textContent = "";
    if (!/^[A-Z0-9_-]{2,40}$/.test(cardNo)) { error.textContent = "কার্ড নম্বরে ইংরেজি অক্ষর, সংখ্যা, - অথবা _ ব্যবহার করুন।"; return; }
    if (!name) { error.textContent = "কর্মীর নাম লিখুন।"; return; }
    const button = $("#employee-save"); setBusy(button, true, "Save হচ্ছে…");
    try {
      const ref = doc(db, "employees", cardNo);
      const old = await getDoc(ref);
      await setDoc(ref, {
        employeeCode: cardNo, name, active: true,
        updatedAt: serverTimestamp(),
        ...(old.exists() ? {} : { createdAt: serverTimestamp() })
      }, { merge: true });
      notify(editing ? "কর্মীর নাম আপডেট হয়েছে।" : "নতুন কর্মী যোগ হয়েছে।");
      await renderEmployees();
    } catch (err) { error.textContent = errorText(err); }
    finally { setBusy(button, false); }
  });
}

function splitCardNumbers(raw) {
  return [...new Set(String(raw || "").split(/[\s,;，、]+/).map(cleanCard).filter(Boolean))];
}
async function fetchRecordsForCards(cards) {
  const all = [];
  for (let i = 0; i < cards.length; i += 30) {
    const group = cards.slice(i, i + 30);
    const q = query(collection(db, "attendance"), where("employeeCode", "in", group));
    const snap = await getDocs(q);
    all.push(...snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }
  return all;
}
function resultCard(item, year) {
  const detail = item.records.length
    ? item.records.map(r => `<span class="history-tag ${CODE_CLASS[r.status] || ""}">${fmtDate(r.date)} · ${r.status}</span>`).join("")
    : `<span class="no-history">এই বছরে কোনো CL / SL / A রেকর্ড নেই</span>`;
  return `<article class="result-card">
    <div class="result-card-head"><div><div class="result-name">${escapeHtml(item.name)}</div><div class="result-cardno">কার্ড নম্বর: ${escapeHtml(item.cardNo)}</div></div><div class="period-tag">${escapeHtml(String(year))}</div></div>
    <div class="count-grid">
      <div class="count-box cl"><span>CL</span><strong>${bn(item.counts.CL)}</strong><small>পারিবারিক ছুটি</small></div>
      <div class="count-box sl"><span>SL</span><strong>${bn(item.counts.SL)}</strong><small>মেডিকেল ছুটি</small></div>
      <div class="count-box absent"><span>A</span><strong>${bn(item.counts.A)}</strong><small>অনুপস্থিত</small></div>
    </div>
    <div class="history-wrap"><strong>তারিখভিত্তিক রেকর্ড</strong><div class="history-list">${detail}</div></div>
    <div class="result-total">মোট: <strong>${bn(item.total)} দিন</strong></div>
  </article>`;
}
async function runSearch() {
  const button = $("#report-search");
  const raw = $("#card-search").value;
  const cards = splitCardNumbers(raw);
  const year = Number($("#report-year").value);
  const error = $("#report-error");
  error.textContent = "";
  if (!cards.length) { error.textContent = "কমপক্ষে একটি কার্ড নম্বর লিখুন।"; return; }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) { error.textContent = "সঠিক বছর লিখুন।"; return; }
  setBusy(button, true, "খোঁজা হচ্ছে…");
  try {
    await loadEmployees();
    const [records] = await Promise.all([fetchRecordsForCards(cards)]);
    const yearRecords = records.filter(r => String(r.date || "").startsWith(`${year}-`) && ["CL", "SL", "A"].includes(r.status));
    const employeeMap = new Map(employees.map(e => [e.cardNo, e]));
    lastReport = cards.map(cardNo => {
      const own = yearRecords.filter(r => cleanCard(r.employeeCode) === cardNo).sort((a, b) => a.date.localeCompare(b.date));
      const counts = { CL: 0, SL: 0, A: 0 };
      own.forEach(r => counts[r.status]++);
      const employee = employeeMap.get(cardNo);
      return {
        cardNo,
        name: employee?.name || own[0]?.employeeName || "কর্মীর নাম পাওয়া যায়নি",
        counts, records: own, total: counts.CL + counts.SL + counts.A
      };
    });
    const printArea = $("#report-print-area");
    printArea.innerHTML = `
      <div class="print-heading"><div class="print-brand">PeopleDesk</div><h2>কর্মীর ছুটি ও অনুপস্থিতির স্ট্যাটাস</h2><p>হিসাবের বছর: ${bn(year)} · রিপোর্ট তৈরির তারিখ: ${fmtDate(todayKey())}</p></div>
      <div class="print-grid">${lastReport.map(item => resultCard(item, year)).join("")}</div>
      <div class="print-foot">CL = পারিবারিক ছুটি · SL = মেডিকেল ছুটি · A = অনুপস্থিত</div>`;
    $("#report-results").hidden = false;
    $("#report-results-count").textContent = `${bn(cards.length)}টি কার্ড নম্বরের ফলাফল`;
  } catch (e) { error.textContent = errorText(e); }
  finally { setBusy(button, false); }
}
function renderReport() {
  const root = $("#page-content");
  const currentYear = new Date().getFullYear();
  root.innerHTML = `
    <div class="page-title"><div><div class="eyebrow">EMPLOYEE STATUS REPORT</div><h1>CL / SL / A স্ট্যাটাস রিপোর্ট</h1><p>এক বা একাধিক কার্ড নম্বর লিখে একসঙ্গে কর্মীদের হিসাব দেখুন।</p></div></div>
    <section class="panel search-panel">
      <form id="report-form">
        <label class="full">কার্ড নম্বর লিখুন <textarea id="card-search" rows="3" placeholder="OPT68253, OPT66240, OPT51231" required></textarea></label>
        <div class="search-bottom"><label>হিসাবের বছর <input id="report-year" type="number" min="2000" max="2100" value="${currentYear}" required></label><button id="report-search" class="btn btn-primary" type="submit">Search করুন</button></div>
        <p class="input-hint">কমা, স্পেস বা নতুন লাইনে আলাদা করে একাধিক কার্ড নম্বর লিখতে পারবেন।</p>
        <div id="report-error" class="form-error" role="alert"></div>
      </form>
    </section>
    <section id="report-results" class="report-results" hidden>
      <div class="result-toolbar"><strong id="report-results-count"></strong><button id="print-report" class="btn btn-primary" type="button">A4 Print / PDF</button></div>
      <div id="report-print-area"></div>
    </section>`;
  $("#report-form").addEventListener("submit", e => { e.preventDefault(); runSearch(); });
  $("#print-report").addEventListener("click", () => window.print());
}

async function handleLogin(event) {
  event.preventDefault();
  $("#login-error").textContent = "";
  const button = $("#login-submit"); setBusy(button, true, "Login হচ্ছে…");
  try { await signInWithEmailAndPassword(auth, $("#login-email").value.trim(), $("#login-password").value); }
  catch (e) { $("#login-error").textContent = errorText(e); }
  finally { setBusy(button, false); }
}
async function handleForgotPassword() {
  const email = $("#login-email").value.trim();
  if (!email) { $("#login-error").textContent = "আগে Email লিখুন।"; return; }
  try { await sendPasswordResetEmail(auth, email); $("#login-error").textContent = "Password reset link আপনার email-এ পাঠানো হয়েছে।"; }
  catch (e) { $("#login-error").textContent = errorText(e); }
}
async function handleSignOut() { await signOut(auth).catch(e => notify(errorText(e), "error")); }

$("#login-form").addEventListener("submit", handleLogin);
$("#forgot-password").addEventListener("click", handleForgotPassword);
$("#signout-button").addEventListener("click", handleSignOut);
$$(".tab").forEach(button => button.addEventListener("click", () => switchTab(button.dataset.tab)));

if (!isFirebaseConfigured) {
  showLogin("Firebase config পাওয়া যায়নি। firebase-config.js পরীক্ষা করুন。");
} else {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    onAuthStateChanged(auth, async user => {
      currentUser = user;
      if (!user) { showLogin(); return; }
      try {
        const marker = await getDoc(doc(db, "admins", user.uid));
        const data = marker.exists() ? marker.data() : null;
        if (!data || data.role !== "admin" || data.enabled !== true) {
          await signOut(auth);
          showLogin("এই অ্যাকাউন্টটি Admin হিসেবে অনুমোদিত নয়। Firebase-এর admins/{UID} document পরীক্ষা করুন।");
          return;
        }
        showApp();
      } catch (e) {
        await signOut(auth).catch(() => {});
        showLogin(errorText(e));
      }
    });
  } catch (e) { showLogin(`Firebase চালু করা যায়নি: ${e.message}`); }
}
