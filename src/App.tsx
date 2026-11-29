import { useEffect, useMemo, useState } from "react";
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, User
} from "firebase/auth";
import {
  collection, doc, getDoc, getDocs, query, where, setDoc, increment,
  serverTimestamp
} from "firebase/firestore";
import { Search, Users, CalendarDays, LogOut, Plus, Printer, Languages, ShieldCheck } from "lucide-react";
import { ADMIN_UID, auth, db } from "./firebase";

type LeaveType = "CL" | "SL" | "A";
type Employee = { cardNumber: string; name: string; section: string; designation?: string };
type LeaveRecord = { cardNumber: string; year: number; month: number; type: LeaveType; days: number };

const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const quota: Record<"CL" | "SL", number> = { CL: 10, SL: 14 };

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [lang, setLang] = useState<"bn" | "en">("bn");
  const [cardInput, setCardInput] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<LeaveRecord[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [employeeForm, setEmployeeForm] = useState({ cardNumber: "", name: "", section: "" });
  const [leaveForm, setLeaveForm] = useState({ cardNumber: "", year: String(new Date().getFullYear()), month: String(new Date().getMonth() + 1), type: "CL" as LeaveType, days: "1" });

  const bn = lang === "bn";
  const t = (en: string, bangla: string) => bn ? bangla : en;

  useEffect(() => onAuthStateChanged(auth, (current) => {
    if (current && ADMIN_UID && current.uid === ADMIN_UID) setUser(current);
    else {
      setUser(null);
      if (current) void signOut(auth);
    }
    setAuthReady(true);
  }), []);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoginError("");
    try {
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!ADMIN_UID || credential.user.uid !== ADMIN_UID) {
        await signOut(auth);
        throw new Error("এই অ্যাকাউন্টের Admin অনুমতি নেই।");
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Login failed");
    }
  }

  async function searchCards(e?: React.FormEvent) {
    e?.preventDefault();
    const ids = [...new Set(cardInput.split(/[,\s;]+/).map(v => v.trim()).filter(Boolean))];
    if (!ids.length) { setMessage(t("Enter at least one card number.", "অন্তত একটি কার্ড নম্বর লিখুন।")); return; }
    setLoading(true); setMessage(""); setSearched(false);
    try {
      const employeeResults = await Promise.all(ids.map(async (id) => {
        const snap = await getDoc(doc(db, "employees", id));
        return snap.exists() ? snap.data() as Employee : { cardNumber: id, name: t("Employee not found", "কর্মী পাওয়া যায়নি"), section: "—" };
      }));
      const recordResults: LeaveRecord[] = [];
      // Firestore "in" queries support up to 30 values; split larger searches into chunks.
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        const q = query(collection(db, "leave_records"), where("cardNumber", "in", chunk), where("year", "==", year));
        const snap = await getDocs(q);
        snap.forEach(d => recordResults.push(d.data() as LeaveRecord));
      }
      setEmployees(employeeResults); setRecords(recordResults); setSearched(true);
      setMessage(t(`${ids.length} card number(s) searched.`, `${ids.length}টি কার্ড নম্বর সার্চ করা হয়েছে।`));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Search failed");
    } finally { setLoading(false); }
  }

  async function saveEmployee(e: React.FormEvent) {
    e.preventDefault(); setMessage("");
    const cardNumber = employeeForm.cardNumber.trim();
    if (!cardNumber || !employeeForm.name.trim()) { setMessage(t("Card number and name are required.", "কার্ড নম্বর ও নাম আবশ্যক।")); return; }
    try {
      await setDoc(doc(db, "employees", cardNumber), {
        cardNumber, name: employeeForm.name.trim(), section: employeeForm.section.trim(),
        updatedAt: serverTimestamp(), createdAt: serverTimestamp()
      }, { merge: true });
      setEmployeeForm({ cardNumber: "", name: "", section: "" });
      setMessage(t("Employee saved.", "কর্মীর তথ্য সংরক্ষিত হয়েছে।"));
    } catch (err) { setMessage(err instanceof Error ? err.message : "Save failed"); }
  }

  async function saveLeave(e: React.FormEvent) {
    e.preventDefault(); setMessage("");
    const cardNumber = leaveForm.cardNumber.trim();
    const y = Number(leaveForm.year), m = Number(leaveForm.month), days = Number(leaveForm.days);
    if (!cardNumber || !Number.isInteger(y) || m < 1 || m > 12 || !Number.isFinite(days) || days <= 0) {
      setMessage(t("Enter valid card, year, month and days.", "সঠিক কার্ড নম্বর, বছর, মাস ও দিনের সংখ্যা দিন।")); return;
    }
    if (leaveForm.type !== "A") {
      const existingSnap = await getDoc(doc(db, "leave_records", `${cardNumber}_${y}_${m}_${leaveForm.type}`));
      const existingDays = existingSnap.exists() ? Number(existingSnap.data().days || 0) : 0;
      const totalSnap = await getDocs(query(collection(db, "leave_records"),
        where("cardNumber", "==", cardNumber), where("year", "==", y), where("type", "==", leaveForm.type)));
      const used = totalSnap.docs.reduce((sum, d) => sum + Number(d.data().days || 0), 0);
      if (used + days > quota[leaveForm.type]) {
        setMessage(t(`This entry exceeds the yearly ${leaveForm.type} quota (${quota[leaveForm.type]} days). Already used: ${used}.`,
          `এই এন্ট্রি বার্ষিক ${leaveForm.type} কোটা (${quota[leaveForm.type]} দিন) ছাড়িয়ে যাচ্ছে। ইতিমধ্যে ব্যবহৃত: ${used} দিন।`));
        return;
      }
    }
    try {
      const recordId = `${cardNumber}_${y}_${m}_${leaveForm.type}`;
      await setDoc(doc(db, "leave_records", recordId), {
        cardNumber, year: y, month: m, type: leaveForm.type,
        days: increment(days), updatedAt: serverTimestamp()
      }, { merge: true });
      setMessage(t("Leave record saved.", "ছুটির রেকর্ড সংরক্ষিত হয়েছে।"));
      if (searched) await searchCards();
    } catch (err) { setMessage(err instanceof Error ? err.message : "Save failed"); }
  }

  const resultCards = useMemo(() => employees.map(emp => {
    const rows = months.map((_, index) => {
      const monthRecords = records.filter(r => r.cardNumber === emp.cardNumber && r.month === index + 1);
      const sum = (type: LeaveType) => monthRecords.filter(r => r.type === type).reduce((n, r) => n + Number(r.days || 0), 0);
      return { month: index + 1, CL: sum("CL"), SL: sum("SL"), A: sum("A") };
    });
    const total = {
      CL: rows.reduce((n, r) => n + r.CL, 0),
      SL: rows.reduce((n, r) => n + r.SL, 0),
      A: rows.reduce((n, r) => n + r.A, 0)
    };
    return { emp, rows, total };
  }), [employees, records]);

  if (!authReady) return <main className="center"><div className="panel">Loading…</div></main>;

  if (!user) return <main className="login-shell">
    <form className="login-card" onSubmit={login}>
      <div className="brand-icon"><ShieldCheck /></div>
      <p className="eyebrow">WORKER LEAVE MANAGEMENT</p>
      <h1>{t("Admin Login", "অ্যাডমিন লগইন")}</h1>
      <p className="muted">{t("Sign in with your authorized administrator account.", "আপনার অনুমোদিত অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করুন।")}</p>
      <label>{t("Email", "ইমেইল")}<input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>{t("Password", "পাসওয়ার্ড")}<input type="password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
      {loginError && <p className="error">{loginError}</p>}
      <button className="primary full">{t("Sign in", "লগইন করুন")}</button>
      <small className="muted">Only the configured Admin UID is allowed.</small>
    </form>
  </main>;

  return <main className="app-shell">
    <header className="topbar">
      <div><p className="eyebrow">WORKER LEAVE MANAGEMENT</p><h1>{t("Employee Leave Register", "কর্মী ছুটির রেজিস্টার")}</h1></div>
      <div className="top-actions">
        <button className="secondary" onClick={() => setLang(bn ? "en" : "bn")}><Languages size={16}/>{bn ? "English" : "বাংলা"}</button>
        <button className="secondary" onClick={() => signOut(auth)}><LogOut size={16}/>{t("Logout", "লগআউট")}</button>
      </div>
    </header>

    <section className="stats">
      <article className="stat"><Users/><span>{t("Annual CL quota", "বার্ষিক CL বরাদ্দ")}</span><strong>10 {t("days", "দিন")}</strong></article>
      <article className="stat"><CalendarDays/><span>{t("Annual SL quota", "বার্ষিক SL বরাদ্দ")}</span><strong>14 {t("days", "দিন")}</strong></article>
      <article className="stat"><CalendarDays/><span>{t("Absent", "অনুপস্থিতি")}</span><strong>A</strong></article>
    </section>

    <section className="panel">
      <h2><Users size={19}/>{t("Employee Records", "কর্মীর তথ্য যোগ করুন")}</h2>
      <form className="form-grid" onSubmit={saveEmployee}>
        <label>{t("Card number", "কার্ড নম্বর")}<input value={employeeForm.cardNumber} onChange={e=>setEmployeeForm({...employeeForm,cardNumber:e.target.value})} placeholder="68253" required /></label>
        <label>{t("Employee name", "কর্মীর নাম")}<input value={employeeForm.name} onChange={e=>setEmployeeForm({...employeeForm,name:e.target.value})} required /></label>
        <label>{t("Section", "সেকশন")}<input value={employeeForm.section} onChange={e=>setEmployeeForm({...employeeForm,section:e.target.value})} placeholder="Sewing-O" /></label>
        <button className="primary"><Plus size={16}/>{t("Save employee", "কর্মী সংরক্ষণ")}</button>
      </form>
    </section>

    <section className="panel">
      <h2><Plus size={19}/>{t("Add monthly leave entry", "মাসিক ছুটির তথ্য যোগ করুন")}</h2>
      <form className="form-grid" onSubmit={saveLeave}>
        <label>{t("Card number", "কার্ড নম্বর")}<input value={leaveForm.cardNumber} onChange={e=>setLeaveForm({...leaveForm,cardNumber:e.target.value})} required /></label>
        <label>{t("Year", "বছর")}<input type="number" value={leaveForm.year} onChange={e=>setLeaveForm({...leaveForm,year:e.target.value})} required /></label>
        <label>{t("Month", "মাস")}<select value={leaveForm.month} onChange={e=>setLeaveForm({...leaveForm,month:e.target.value})}>{months.map((m,i)=><option key={m} value={i+1}>{m}</option>)}</select></label>
        <label>{t("Type", "ধরন")}<select value={leaveForm.type} onChange={e=>setLeaveForm({...leaveForm,type:e.target.value as LeaveType})}><option value="CL">CL — Casual Leave</option><option value="SL">SL — Sick Leave</option><option value="A">A — Absent</option></select></label>
        <label>{t("Days", "দিন")}<input type="number" min="0.5" step="0.5" value={leaveForm.days} onChange={e=>setLeaveForm({...leaveForm,days:e.target.value})} required /></label>
        <button className="primary"><Plus size={16}/>{t("Save entry", "রেকর্ড সংরক্ষণ")}</button>
      </form>
      <p className="hint">{t("Enter the total days for this card, month and leave type. Repeated entries for the same month/type are added together.", "একটি কার্ড, মাস ও ছুটির ধরনের মোট দিন লিখুন। একই মাস ও ধরনের পুনরায় এন্ট্রি আগের সংখ্যার সঙ্গে যোগ হবে।")}</p>
    </section>

    <section className="panel">
      <h2><Search size={19}/>{t("Leave Token — Multiple Card Search", "লিভ টোকেন — একাধিক কার্ড সার্চ")}</h2>
      <form onSubmit={searchCards}>
        <label>{t("Card numbers (comma, space or new line separated)", "কার্ড নম্বর (কমা, স্পেস অথবা নতুন লাইনে আলাদা করুন)")}
          <textarea rows={3} value={cardInput} onChange={e=>setCardInput(e.target.value)} placeholder={"68253, 86256, 66211, 66230"} />
        </label>
        <div className="search-row">
          <label>{t("Year", "বছর")}<input type="number" value={year} onChange={e=>setYear(Number(e.target.value))}/></label>
          <button className="primary" disabled={loading}><Search size={16}/>{loading ? t("Searching…", "খোঁজা হচ্ছে…") : t("Search cards", "কার্ড সার্চ করুন")}</button>
          <button type="button" className="secondary" onClick={()=>window.print()}><Printer size={16}/>{t("Print / Save PDF", "প্রিন্ট / PDF")}</button>
        </div>
      </form>
      {message && <p className="notice">{message}</p>}
      {searched && <div className="results">
        <div className="results-heading"><h3>{t("Search results", "সার্চের ফলাফল")} — {year}</h3><span>{resultCards.length} {t("employees", "জন কর্মী")}</span></div>
        {resultCards.map(({emp,rows,total})=><article className="employee-result" key={emp.cardNumber}>
          <div className="employee-heading"><div><strong>ID: {emp.cardNumber}</strong><span>{emp.name} · {emp.section || "—"}</span></div><span className="tag">{t("Annual balance", "বাৎসরিক অবশিষ্ট")}: CL {Math.max(0,quota.CL-total.CL)} / SL {Math.max(0,quota.SL-total.SL)}</span></div>
          <div className="table-wrap"><table>
            <thead><tr><th>{t("Month", "মাস")}</th><th>CL</th><th>SL</th><th>A</th></tr></thead>
            <tbody>
              {rows.map(r=><tr key={r.month}><td>{bn ? ["জানু","ফেব্রু","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টে","অক্টো","নভে","ডিসে"][r.month-1] : months[r.month-1]}</td><td>{r.CL || "—"}</td><td>{r.SL || "—"}</td><td>{r.A || "—"}</td></tr>)}
              <tr className="total-row"><th>{t("Total", "মোট")}</th><th>{total.CL}</th><th>{total.SL}</th><th>{total.A}</th></tr>
            </tbody>
          </table></div>
        </article>)}
      </div>}
    </section>
    <footer>Worker Leave Management · Firebase Firestore · Admin only</footer>
  </main>;
}

export default App;
