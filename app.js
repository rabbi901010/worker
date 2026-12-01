import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged,
  signOut, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc,
  query, where, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const STATUS = ["Present", "Absent", "Leave", "Holiday", "Weekly Off"];
const STATUS_LABELS = {
  Present: "উপস্থিত", Absent: "অনুপস্থিত", Leave: "ছুটি",
  Holiday: "সরকারি ছুটি", "Weekly Off": "সাপ্তাহিক বন্ধ"
};
const STATUS_CLASS = {
  Present: "present", Absent: "absent", Leave: "leave",
  Holiday: "holiday", "Weekly Off": "weekly-off"
};

let app, auth, db;
let currentUser = null;
let currentPage = "dashboard";
let employees = [];
let attendanceCache = [];
let reportRows = [];
let employeeSearch = "";
let attendanceSearch = "";
let reportMonth = monthKey(new Date());
let attendanceDate = dateKey(new Date());
let editingEmployeeCode = null;

function dateKey(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function monthKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function monthRange(month) {
  const [year, mon] = month.split("-").map(Number);
  const lastDay = new Date(year, mon, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(lastDay).padStart(2, "0")}` };
}
function formatDate(dateString, options = { day: "numeric", month: "short", year: "numeric" }) {
  if (!dateString) return "—";
  const [y, m, d] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat("bn-BD", options).format(new Date(y, m - 1, d));
}
function formatNumber(value) { return new Intl.NumberFormat("bn-BD").format(value || 0); }
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function initials(name = "HR") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || "H").slice(0, 2)).toUpperCase();
}
function notify(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  $("#toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 3600);
}
function setButtonBusy(button, busy, busyText = "Working…") {
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.innerHTML;
    button.innerHTML = `<span class="spinner"></span>${busyText}`;
    button.disabled = true;
  } else {
    button.innerHTML = button.dataset.originalText || button.innerHTML;
    button.disabled = false;
  }
}
function showLoginError(message) { $("#login-error").textContent = message; }
function firebaseErrorMessage(error) {
  const code = error?.code || "";
  const messages = {
    "auth/invalid-credential": "ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
    "auth/user-not-found": "এই ইমেইলের কোনো অ্যাকাউন্ট পাওয়া যায়নি।",
    "auth/wrong-password": "পাসওয়ার্ড সঠিক নয়।",
    "auth/too-many-requests": "অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
    "auth/network-request-failed": "ইন্টারনেট সংযোগ পরীক্ষা করুন।",
    "permission-denied": "অনুমতি নেই। Firebase Admin setup ও Security Rules পরীক্ষা করুন।",
    "unavailable": "Firebase-এ সংযোগ করা যাচ্ছে না। পরে আবার চেষ্টা করুন।"
  };
  return messages[code] || error?.message || "কাজটি সম্পন্ন করা যায়নি।";
}
function showLogin() {
  $("#login-view").hidden = false;
  $("#app-view").hidden = true;
}
function showApp() {
  $("#login-view").hidden = true;
  $("#app-view").hidden = false;
  $("#admin-name").textContent = currentUser?.displayName || currentUser?.email?.split("@")[0] || "HR Admin";
  $("#topbar-date").textContent = new Intl.DateTimeFormat("bn-BD", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  $("#footer-year").textContent = new Date().getFullYear();
}

async function fetchEmployees() {
  const snapshot = await getDocs(collection(db, "employees"));
  employees = snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "bn"));
  return employees;
}
async function fetchAttendanceForDate(date) {
  const q = query(collection(db, "attendance"), where("date", "==", date));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}
async function fetchAttendanceForMonth(month) {
  const { start, end } = monthRange(month);
  const q = query(collection(db, "attendance"), where("date", ">=", start), where("date", "<=", end));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}
function attendanceDocId(employeeCode, date) {
  return `${encodeURIComponent(employeeCode)}_${date}`;
}
function activeEmployees() { return employees.filter(employee => employee.active !== false); }
function statusPill(status) {
  if (!status) return `<span class="status-pill status-unmarked">এন্ট্রি হয়নি</span>`;
  return `<span class="status-pill status-${STATUS_CLASS[status] || "unmarked"}">${escapeHtml(STATUS_LABELS[status] || status)}</span>`;
}
function setPage(page) {
  currentPage = page;
  $$(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.page === page));
  const names = { dashboard: "Dashboard", attendance: "Attendance", employees: "Employees", reports: "Reports" };
  $("#breadcrumb-current").textContent = names[page] || "Dashboard";
  closeSidebar();
  renderPage().catch(error => notify(firebaseErrorMessage(error), "error"));
}
function closeSidebar() {
  $("#sidebar").classList.remove("open");
  $("#sidebar-scrim").classList.remove("show");
}
async function renderPage() {
  const content = $("#page-content");
  content.innerHTML = `<div class="loading-state"><span class="spinner"></span>ডেটা লোড হচ্ছে…</div>`;
  if (currentPage === "dashboard") await renderDashboard(content);
  if (currentPage === "attendance") await renderAttendance(content);
  if (currentPage === "employees") await renderEmployees(content);
  if (currentPage === "reports") await renderReports(content);
}

async function renderDashboard(content) {
  const today = dateKey(new Date());
  const [staff, todaysRecords, monthlyRecords] = await Promise.all([
    fetchEmployees(), fetchAttendanceForDate(today), fetchAttendanceForMonth(monthKey(new Date()))
  ]);
  const active = staff.filter(item => item.active !== false);
  const count = status => todaysRecords.filter(item => item.status === status).length;
  const present = count("Present"), absent = count("Absent"), leave = count("Leave");
  const marked = todaysRecords.length;
  const rate = marked ? Math.round((present / marked) * 100) : 0;
  const monthPresent = monthlyRecords.filter(item => item.status === "Present").length;
  const monthAbsent = monthlyRecords.filter(item => item.status === "Absent").length;
  const monthLeave = monthlyRecords.filter(item => item.status === "Leave").length;
  const max = Math.max(marked, 1);
  const recent = [...todaysRecords].sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0)).slice(0, 7);
  const recentRows = recent.map(record => `
    <tr><td><div class="employee-cell"><div class="employee-avatar">${escapeHtml(initials(record.employeeName))}</div><div><strong>${escapeHtml(record.employeeName || "Unknown")}</strong><small>${escapeHtml(record.employeeCode || "")}</small></div></div></td>
    <td>${escapeHtml(record.department || "—")}</td><td>${statusPill(record.status)}</td><td>${escapeHtml(record.remarks || "—")}</td></tr>`).join("");
  content.innerHTML = `
    <div class="page-heading"><div><h1>Dashboard</h1><p>আজকের উপস্থিতি ও কর্মীদের সংক্ষিপ্ত চিত্র।</p></div><div class="heading-actions"><button class="btn btn-primary" data-go="attendance">＋ Take attendance</button></div></div>
    <section class="stat-grid">
      <article class="stat-card"><div class="stat-top"><span class="stat-label">মোট সক্রিয় কর্মী</span><span class="stat-icon blue">♙</span></div><div class="stat-value">${formatNumber(active.length)}</div><div class="stat-foot">বর্তমানে Active employee</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-label">আজ উপস্থিত</span><span class="stat-icon green">✓</span></div><div class="stat-value">${formatNumber(present)}</div><div class="stat-foot">${formatNumber(marked)} জনের এন্ট্রি হয়েছে</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-label">আজ অনুপস্থিত</span><span class="stat-icon red">×</span></div><div class="stat-value">${formatNumber(absent)}</div><div class="stat-foot">আজকের Absent record</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-label">আজ ছুটিতে</span><span class="stat-icon amber">◷</span></div><div class="stat-value">${formatNumber(leave)}</div><div class="stat-foot">আজকের Leave record</div></article>
    </section>
    <section class="dashboard-grid">
      <article class="panel"><div class="panel-header"><div><h2>আজকের Attendance overview</h2><p>${formatDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p></div><button class="simple-link" data-go="attendance">হাজিরা নিন ↗</button></div>
        <div class="metric-row"><div class="metric-box present"><span>Present</span><strong>${formatNumber(present)}</strong></div><div class="metric-box absent"><span>Absent</span><strong>${formatNumber(absent)}</strong></div><div class="metric-box leave"><span>Leave</span><strong>${formatNumber(leave)}</strong></div></div>
        <div class="bar-track"><span class="bar-segment" style="width:${present/max*100}%;background:#169b72"></span><span class="bar-segment" style="width:${absent/max*100}%;background:#d65361"></span><span class="bar-segment" style="width:${leave/max*100}%;background:#d59a40"></span></div>
        <div class="bar-legend"><span class="legend-item"><i class="legend-dot" style="background:#169b72"></i>Present</span><span class="legend-item"><i class="legend-dot" style="background:#d65361"></i>Absent</span><span class="legend-item"><i class="legend-dot" style="background:#d59a40"></i>Leave</span><span class="legend-item">মোট এন্ট্রি: ${formatNumber(marked)}</span></div>
      </article>
      <article class="panel"><div class="panel-header"><div><h2>Monthly attendance snapshot</h2><p>চলতি মাসের রেকর্ড</p></div></div>
        <div class="summary-ring-wrap"><div class="summary-ring" style="--progress:${rate*3.6}deg"><div class="summary-ring-inner"><strong>${formatNumber(rate)}%</strong><small>আজকের হার</small></div></div><div class="ring-copy"><strong>${formatNumber(present)} জন উপস্থিত</strong><p>যাদের হাজিরা এন্ট্রি হয়েছে, তাদের মধ্যে উপস্থিতির হার।</p></div></div>
        <div class="mini-stats"><div class="mini-stat"><span>এই মাসে Present</span><strong>${formatNumber(monthPresent)}</strong></div><div class="mini-stat"><span>এই মাসে Absent</span><strong>${formatNumber(monthAbsent)}</strong></div><div class="mini-stat"><span>এই মাসে Leave</span><strong>${formatNumber(monthLeave)}</strong></div></div>
      </article>
    </section>
    <article class="panel table-panel" style="margin-top:16px"><div class="table-toolbar"><div><h2>আজকের সর্বশেষ এন্ট্রি</h2><div class="section-subtitle">সর্বশেষ ৭টি attendance record</div></div><button class="simple-link" data-go="attendance">সব দেখুন ↗</button></div>
      <div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>STATUS</th><th>REMARKS</th></tr></thead><tbody>${recentRows || `<tr><td colspan="4"><div class="empty-state"><strong>আজকের কোনো হাজিরা পাওয়া যায়নি</strong>Attendance পেজ থেকে প্রথম এন্ট্রি শুরু করুন।</div></td></tr>`}</tbody></table></div>
    </article>`;
}

async function renderAttendance(content) {
  await fetchEmployees();
  const active = activeEmployees();
  const records = await fetchAttendanceForDate(attendanceDate);
  attendanceCache = records;
  const recordMap = new Map(records.map(record => [record.employeeCode, record]));
  const filtered = active.filter(employee => {
    const text = `${employee.employeeCode} ${employee.name} ${employee.department}`.toLowerCase();
    return text.includes(attendanceSearch.toLowerCase());
  });
  const rows = filtered.map(employee => {
    const record = recordMap.get(employee.employeeCode);
    const selected = record?.status || "";
    const options = [`<option value="">— Select status —</option>`, ...STATUS.map(status => `<option value="${status}" ${selected === status ? "selected" : ""}>${STATUS_LABELS[status]} (${status})</option>`)].join("");
    return `<tr data-employee-row="${escapeHtml(employee.employeeCode)}">
      <td><div class="employee-cell"><div class="employee-avatar">${escapeHtml(initials(employee.name))}</div><div><strong>${escapeHtml(employee.name)}</strong><small>${escapeHtml(employee.employeeCode)}</small></div></div></td>
      <td>${escapeHtml(employee.department || "—")}</td><td>${escapeHtml(employee.designation || "—")}</td>
      <td><select class="attendance-select" data-status-id="${escapeHtml(employee.employeeCode)}" aria-label="${escapeHtml(employee.name)} status">${options}</select></td>
      <td><input class="remarks-input" data-remark-id="${escapeHtml(employee.employeeCode)}" value="${escapeHtml(record?.remarks || "")}" maxlength="160" placeholder="Optional remarks"></td>
      <td>${record ? statusPill(record.status) : statusPill("")}</td>
    </tr>`;
  }).join("");
  content.innerHTML = `
    <div class="page-heading"><div><h1>Daily Attendance</h1><p>নির্বাচিত তারিখে কর্মীদের হাজিরা এন্ট্রি বা সংশোধন করুন।</p></div><div class="heading-actions"><button id="refresh-attendance" class="btn btn-outline" type="button">↻ Refresh</button></div></div>
    <div class="filter-bar"><div class="toolbar-row"><label class="toolbar-control">Attendance date <input id="attendance-date" type="date" value="${attendanceDate}"></label><label class="toolbar-control search-control"><span>⌕</span><input id="attendance-search" type="search" value="${escapeHtml(attendanceSearch)}" placeholder="নাম / Employee ID"></label></div><div class="toolbar-row"><span class="section-subtitle">${formatNumber(filtered.length)} / ${formatNumber(active.length)} active employee</span></div></div>
    <article class="panel table-panel"><div class="table-toolbar"><div><h2>কর্মীদের হাজিরা</h2><div class="section-subtitle">${formatDate(attendanceDate)} · Status নির্বাচন করে Save করুন</div></div><div class="toolbar-row"><button id="mark-all-present" class="btn btn-outline" type="button">Mark all present</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th><th>ATTENDANCE STATUS</th><th>REMARKS</th><th>SAVED STATUS</th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty-state"><strong>কোনো Active employee পাওয়া যায়নি</strong>প্রথমে Employees পেজে কর্মী যোগ করুন।</div></td></tr>`}</tbody></table></div>
      <div class="table-foot"><span>শুধু নির্বাচিত status-সহ সারিগুলো সংরক্ষণ হবে। “— Select status —” দিলে আগের রেকর্ড মুছে যাবে।</span><button id="save-attendance" class="btn btn-primary" type="button">Save attendance</button></div>
    </article>
    <p class="inline-note">নোট: একই Employee ID ও তারিখের জন্য একটি রেকর্ড থাকবে। পুনরায় Save করলে আগের রেকর্ড update হবে।</p>`;
  $("#attendance-date").addEventListener("change", async event => { attendanceDate = event.target.value || dateKey(new Date()); await renderAttendance($("#page-content")); });
  $("#attendance-search").addEventListener("input", event => { attendanceSearch = event.target.value; renderAttendance($("#page-content")).catch(error => notify(firebaseErrorMessage(error), "error")); });
  $("#refresh-attendance").addEventListener("click", () => renderAttendance($("#page-content")).catch(error => notify(firebaseErrorMessage(error), "error")));
  $("#mark-all-present").addEventListener("click", () => $$("[data-status-id]").forEach(select => { select.value = "Present"; }));
  $("#save-attendance").addEventListener("click", saveAttendance);
}

async function saveAttendance() {
  const button = $("#save-attendance");
  const statusInputs = $$("[data-status-id]");
  if (!statusInputs.length) return notify("কোনো কর্মী পাওয়া যায়নি।", "error");
  const recordsToSave = statusInputs.map(select => {
    const employee = employees.find(item => item.employeeCode === select.dataset.statusId);
    const remarks = $(`[data-remark-id="${CSS.escape(select.dataset.statusId)}"]`)?.value.trim() || "";
    return { employee, status: select.value, remarks };
  }).filter(item => item.employee);
  if (!recordsToSave.some(item => item.status || attendanceCache.some(record => record.employeeCode === item.employee.employeeCode))) {
    return notify("কমপক্ষে একজন কর্মীর Status নির্বাচন করুন।", "error");
  }
  setButtonBusy(button, true, "Saving…");
  try {
    const batch = writeBatch(db);
    for (const item of recordsToSave) {
      const id = attendanceDocId(item.employee.employeeCode, attendanceDate);
      const ref = doc(db, "attendance", id);
      if (!item.status) {
        if (attendanceCache.some(record => record.employeeCode === item.employee.employeeCode)) batch.delete(ref);
        continue;
      }
      batch.set(ref, {
        employeeCode: item.employee.employeeCode,
        employeeName: item.employee.name,
        department: item.employee.department || "",
        designation: item.employee.designation || "",
        date: attendanceDate,
        status: item.status,
        remarks: item.remarks,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid
      }, { merge: true });
    }
    await batch.commit();
    notify("হাজিরা সফলভাবে সংরক্ষণ হয়েছে।");
    await renderAttendance($("#page-content"));
  } catch (error) {
    notify(firebaseErrorMessage(error), "error");
  } finally {
    setButtonBusy(button, false);
  }
}

async function renderEmployees(content) {
  await fetchEmployees();
  const filtered = employees.filter(employee => `${employee.employeeCode} ${employee.name} ${employee.department} ${employee.designation || ""}`.toLowerCase().includes(employeeSearch.toLowerCase()));
  const rows = filtered.map(employee => `<tr>
    <td><div class="employee-cell"><div class="employee-avatar">${escapeHtml(initials(employee.name))}</div><div><strong>${escapeHtml(employee.name)}</strong><small>${escapeHtml(employee.employeeCode)}</small></div></div></td>
    <td>${escapeHtml(employee.department || "—")}</td><td>${escapeHtml(employee.designation || "—")}</td><td>${escapeHtml(employee.joiningDate ? formatDate(employee.joiningDate) : "—")}</td>
    <td>${employee.active === false ? `<span class="status-pill status-absent">Inactive</span>` : `<span class="status-pill status-present">Active</span>`}</td>
    <td><div class="employee-actions"><button class="action-button" data-edit-employee="${escapeHtml(employee.employeeCode)}">Edit</button>${employee.active === false ? `<button class="action-button" data-toggle-active="${escapeHtml(employee.employeeCode)}" data-next-active="true">Activate</button>` : `<button class="action-button danger" data-toggle-active="${escapeHtml(employee.employeeCode)}" data-next-active="false">Deactivate</button>`}</div></td>
  </tr>`).join("");
  content.innerHTML = `
    <div class="page-heading"><div><h1>Employees</h1><p>কর্মীর প্রোফাইল ও Active / Inactive অবস্থা পরিচালনা করুন।</p></div><div class="heading-actions"><button id="add-employee-button" class="btn btn-primary" type="button">＋ Add employee</button></div></div>
    <section class="stat-grid"><article class="stat-card"><div class="stat-top"><span class="stat-label">মোট কর্মী</span><span class="stat-icon blue">♙</span></div><div class="stat-value">${formatNumber(employees.length)}</div><div class="stat-foot">সব Employee record</div></article><article class="stat-card"><div class="stat-top"><span class="stat-label">Active</span><span class="stat-icon green">✓</span></div><div class="stat-value">${formatNumber(employees.filter(e => e.active !== false).length)}</div><div class="stat-foot">বর্তমানে কর্মরত</div></article><article class="stat-card"><div class="stat-top"><span class="stat-label">Inactive</span><span class="stat-icon amber">Ⅱ</span></div><div class="stat-value">${formatNumber(employees.filter(e => e.active === false).length)}</div><div class="stat-foot">নিষ্ক্রিয় Employee</div></article><article class="stat-card"><div class="stat-top"><span class="stat-label">Departments</span><span class="stat-icon blue">▤</span></div><div class="stat-value">${formatNumber(new Set(employees.map(e => e.department).filter(Boolean)).size)}</div><div class="stat-foot">আলাদা বিভাগ</div></article></section>
    <article class="panel table-panel"><div class="table-toolbar"><div><h2>Employee directory</h2><div class="section-subtitle">${formatNumber(filtered.length)} জন কর্মী</div></div><div class="toolbar-row"><label class="toolbar-control search-control"><span>⌕</span><input id="employee-search" type="search" value="${escapeHtml(employeeSearch)}" placeholder="নাম, ID বা Department"></label></div></div>
      <div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th><th>JOINING DATE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty-state"><strong>এখনো কোনো কর্মী যোগ করা হয়নি</strong>“Add employee” দিয়ে প্রথম কর্মী যুক্ত করুন।</div></td></tr>`}</tbody></table></div>
      <div class="table-foot"><span>কর্মী Delete না করে Deactivate করা হয়, যাতে পুরোনো হাজিরার হিসাব থাকে।</span><span>Showing ${formatNumber(filtered.length)} records</span></div>
    </article>`;
  $("#add-employee-button").addEventListener("click", () => openEmployeeModal());
  $("#employee-search").addEventListener("input", event => { employeeSearch = event.target.value; renderEmployees($("#page-content")).catch(error => notify(firebaseErrorMessage(error), "error")); });
  $$('[data-edit-employee]').forEach(button => button.addEventListener("click", () => {
    const employee = employees.find(item => item.employeeCode === button.dataset.editEmployee);
    if (employee) openEmployeeModal(employee);
  }));
  $$('[data-toggle-active]').forEach(button => button.addEventListener("click", () => toggleEmployeeActive(button.dataset.toggleActive, button.dataset.nextActive === "true")));
}

function openEmployeeModal(employee = null) {
  editingEmployeeCode = employee?.employeeCode || null;
  $("#employee-modal-title").textContent = employee ? "Edit employee" : "Add employee";
  $("#employee-original-code").value = employee?.employeeCode || "";
  $("#employee-code").value = employee?.employeeCode || "";
  $("#employee-code").disabled = Boolean(employee);
  $("#employee-name").value = employee?.name || "";
  $("#employee-department").value = employee?.department || "";
  $("#employee-designation").value = employee?.designation || "";
  $("#employee-joining").value = employee?.joiningDate || dateKey(new Date());
  $("#employee-active").value = employee?.active === false ? "false" : "true";
  $("#employee-form-error").textContent = "";
  $("#employee-modal").hidden = false;
  $("#employee-name").focus();
}
function closeEmployeeModal() {
  $("#employee-modal").hidden = true;
  $("#employee-form").reset();
  $("#employee-code").disabled = false;
  editingEmployeeCode = null;
}
async function saveEmployee(event) {
  event.preventDefault();
  const button = $("#employee-save");
  const code = $("#employee-code").value.trim().toUpperCase();
  const name = $("#employee-name").value.trim();
  const department = $("#employee-department").value.trim();
  const designation = $("#employee-designation").value.trim();
  const joiningDate = $("#employee-joining").value;
  const active = $("#employee-active").value === "true";
  const error = $("#employee-form-error");
  error.textContent = "";
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) { error.textContent = "Employee ID-তে ২–৩২টি ইংরেজি অক্ষর, সংখ্যা, - অথবা _ ব্যবহার করুন।"; return; }
  if (!name || !department) { error.textContent = "নাম ও Department পূরণ করুন।"; return; }
  setButtonBusy(button, true, "Saving…");
  try {
    const employeeData = { employeeCode: code, name, department, designation, joiningDate, active, updatedAt: serverTimestamp() };
    if (editingEmployeeCode) {
      await updateDoc(doc(db, "employees", editingEmployeeCode), employeeData);
      notify("কর্মীর তথ্য আপডেট হয়েছে।");
    } else {
      await setDoc(doc(db, "employees", code), { ...employeeData, createdAt: serverTimestamp() });
      notify("নতুন কর্মী যোগ হয়েছে।");
    }
    closeEmployeeModal();
    await renderEmployees($("#page-content"));
  } catch (error) {
    if (error.code === "already-exists") error.textContent = "এই Employee ID আগে থেকেই আছে।";
    else $("#employee-form-error").textContent = firebaseErrorMessage(error);
  } finally {
    setButtonBusy(button, false);
  }
}
async function toggleEmployeeActive(code, nextActive) {
  const employee = employees.find(item => item.employeeCode === code);
  if (!employee) return;
  const action = nextActive ? "Activate" : "Deactivate";
  if (!window.confirm(`${employee.name} (${code}) ${action} করতে চান?`)) return;
  try {
    await updateDoc(doc(db, "employees", code), { active: nextActive, updatedAt: serverTimestamp() });
    notify(nextActive ? "কর্মী Activate হয়েছে।" : "কর্মী Deactivate হয়েছে।");
    await renderEmployees($("#page-content"));
  } catch (error) { notify(firebaseErrorMessage(error), "error"); }
}

async function renderReports(content) {
  await fetchEmployees();
  const records = await fetchAttendanceForMonth(reportMonth);
  attendanceCache = records;
  const employeeMap = new Map(employees.map(employee => [employee.employeeCode, employee]));
  const totals = Object.fromEntries(STATUS.map(status => [status, records.filter(record => record.status === status).length]));
  const rows = employees.map(employee => {
    const own = records.filter(record => record.employeeCode === employee.employeeCode);
    const count = status => own.filter(record => record.status === status).length;
    const present = count("Present"), absent = count("Absent"), leave = count("Leave");
    const denominator = present + absent + leave;
    const rate = denominator ? Math.round(present / denominator * 100) : 0;
    return { employee, present, absent, leave, holiday: count("Holiday"), weeklyOff: count("Weekly Off"), total: own.length, rate };
  }).filter(row => row.total || row.employee.active !== false);
  reportRows = rows;
  const tableRows = rows.map(row => `<tr><td><div class="employee-cell"><div class="employee-avatar">${escapeHtml(initials(row.employee.name))}</div><div><strong>${escapeHtml(row.employee.name)}</strong><small>${escapeHtml(row.employee.employeeCode)}</small></div></div></td><td>${escapeHtml(row.employee.department || "—")}</td><td>${formatNumber(row.present)}</td><td>${formatNumber(row.absent)}</td><td>${formatNumber(row.leave)}</td><td>${formatNumber(row.holiday)}</td><td>${formatNumber(row.weeklyOff)}</td><td><strong>${formatNumber(row.rate)}%</strong></td></tr>`).join("");
  content.innerHTML = `
    <div class="page-heading"><div><h1>Attendance Reports</h1><p>মাসভিত্তিক কর্মী উপস্থিতি ও ছুটির সারসংক্ষেপ।</p></div><div class="heading-actions"><button id="export-report" class="btn btn-primary" type="button">↓ Export CSV</button></div></div>
    <div class="filter-bar"><div><strong class="section-title">Monthly report</strong><div class="section-subtitle">কর্মীভিত্তিক attendance count</div></div><div class="toolbar-row"><label class="toolbar-control">মাস নির্বাচন <input id="report-month" type="month" value="${reportMonth}"></label></div></div>
    <section class="report-summary"><article class="report-chip"><span>Total records</span><strong>${formatNumber(records.length)}</strong></article><article class="report-chip"><span>Present</span><strong style="color:var(--green)">${formatNumber(totals.Present)}</strong></article><article class="report-chip"><span>Absent</span><strong style="color:var(--red)">${formatNumber(totals.Absent)}</strong></article><article class="report-chip"><span>Leave</span><strong style="color:var(--amber)">${formatNumber(totals.Leave)}</strong></article><article class="report-chip"><span>Holiday / Off</span><strong>${formatNumber(totals.Holiday + totals["Weekly Off"])}</strong></article></section>
    <article class="panel table-panel"><div class="table-toolbar"><div><h2>Employee attendance summary</h2><div class="section-subtitle">${escapeHtml(reportMonth)} · ${formatNumber(rows.length)} জন কর্মী</div></div></div>
      <div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>PRESENT</th><th>ABSENT</th><th>LEAVE</th><th>HOLIDAY</th><th>WEEKLY OFF</th><th>ATTENDANCE %*</th></tr></thead><tbody>${tableRows || `<tr><td colspan="8"><div class="empty-state"><strong>এই মাসে কোনো রিপোর্ট নেই</strong>Attendance পেজে হাজিরা এন্ট্রি করলে রিপোর্ট এখানে দেখা যাবে।</div></td></tr>`}</tbody></table></div>
    </article>
    <p class="inline-note">* Attendance % = Present ÷ (Present + Absent + Leave)। Holiday ও Weekly Off এই হিসাবের denominator-এ ধরা হয়নি।</p>`;
  $("#report-month").addEventListener("change", async event => { reportMonth = event.target.value || monthKey(new Date()); await renderReports($("#page-content")); });
  $("#export-report").addEventListener("click", exportReportCsv);
}
function csvCell(value) {
  let safe = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(safe)) safe = `'${safe}`;
  return `"${safe.replace(/"/g, '""')}"`;
}
function downloadCsv(filename, rows) {
  const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}
function exportReportCsv() {
  const rows = [["Employee ID", "Employee Name", "Department", "Present", "Absent", "Leave", "Holiday", "Weekly Off", "Attendance %"]];
  reportRows.forEach(row => rows.push([row.employee.employeeCode, row.employee.name, row.employee.department, row.present, row.absent, row.leave, row.holiday, row.weeklyOff, `${row.rate}%`]));
  downloadCsv(`attendance-report-${reportMonth}.csv`, rows);
  notify("CSV রিপোর্ট ডাউনলোড শুরু হয়েছে।");
}

async function handleLogin(event) {
  event.preventDefault();
  showLoginError("");
  const button = $("#login-submit");
  setButtonBusy(button, true, "Signing in…");
  try {
    await signInWithEmailAndPassword(auth, $("#login-email").value.trim(), $("#login-password").value);
  } catch (error) {
    showLoginError(firebaseErrorMessage(error));
  } finally {
    setButtonBusy(button, false);
  }
}
async function handleForgotPassword() {
  const email = $("#login-email").value.trim();
  if (!email) return showLoginError("আগে আপনার Admin email লিখুন, তারপর Forgot password চাপুন।");
  try {
    await sendPasswordResetEmail(auth, email);
    showLoginError("Password reset link আপনার email-এ পাঠানো হয়েছে।");
  } catch (error) { showLoginError(firebaseErrorMessage(error)); }
}
async function handleSignOut() {
  try { await signOut(auth); } catch (error) { notify(firebaseErrorMessage(error), "error"); }
}

function wireStaticEvents() {
  $("#login-form").addEventListener("submit", handleLogin);
  $("#forgot-password").addEventListener("click", handleForgotPassword);
  $("#signout-button").addEventListener("click", handleSignOut);
  $("#employee-form").addEventListener("submit", saveEmployee);
  $("#modal-close").addEventListener("click", closeEmployeeModal);
  $("#modal-cancel").addEventListener("click", closeEmployeeModal);
  $("#employee-modal").addEventListener("click", event => { if (event.target === $("#employee-modal")) closeEmployeeModal(); });
  $$(".nav-item").forEach(button => button.addEventListener("click", () => setPage(button.dataset.page)));
  $("#menu-toggle").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#sidebar-scrim").classList.add("show"); });
  $("#sidebar-close").addEventListener("click", closeSidebar);
  $("#sidebar-scrim").addEventListener("click", closeSidebar);
  $("#page-content").addEventListener("click", event => {
    const target = event.target.closest("[data-go]");
    if (target) setPage(target.dataset.go);
  });
}

function boot() {
  wireStaticEvents();
  if (!isFirebaseConfigured) {
    showLogin();
    showLoginError("Firebase config এখনো যোগ করা হয়নি। README.md অনুসরণ করে firebase-config.js পূরণ করুন।");
    $("#login-submit").disabled = true;
    return;
  }
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (error) {
    showLogin();
    showLoginError(`Firebase initialization error: ${error.message}`);
    return;
  }
  onAuthStateChanged(auth, async user => {
    currentUser = user;
    if (!user) { showLogin(); return; }
    try {
      const adminMarker = await getDoc(doc(db, "admins", user.uid));
      const adminData = adminMarker.exists() ? adminMarker.data() : null;
      if (!adminData || adminData.role !== "admin" || adminData.enabled !== true) {
        await signOut(auth);
        showLoginError("এই অ্যাকাউন্টটি Admin হিসেবে অনুমোদিত নয়। Firebase Console-এ admins/আপনার-UID document তৈরি করে role=admin ও enabled=true দিন।");
        return;
      }
      showApp();
      await setPage("dashboard");
    } catch (error) {
      await signOut(auth).catch(() => {});
      showLogin();
      showLoginError(firebaseErrorMessage(error));
    }
  });
}

boot();
