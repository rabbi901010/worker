import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { addDoc, collection, getDocs, query, where, type DocumentData } from 'firebase/firestore';
import { CalendarDays, Search, Users, LogOut, Plus, Printer, Languages, ShieldCheck, RefreshCw } from 'lucide-react';
import { ADMIN_UID, auth, db, firebaseReady } from './firebase';

type Employee = { id: string; cardNumber: string; name: string; section: string };
type Leave = { employeeId: string; year: number; month: number; type: 'CL' | 'SL' | 'A'; days: number };
const MONTHS = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
const EN_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]); const [leaves, setLeaves] = useState<Leave[]>([]);
  const [search, setSearch] = useState(''); const [year, setYear] = useState(new Date().getFullYear());
  const [lang, setLang] = useState<'bn'|'en'>('bn'); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const [employeeForm, setEmployeeForm] = useState({cardNumber:'', name:'', section:''});
  const [leaveForm, setLeaveForm] = useState({cardNumber:'', month:String(new Date().getMonth()+1), type:'CL' as 'CL'|'SL'|'A', days:'1'});
  const t = (bn: string, en: string) => lang === 'bn' ? bn : en;

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (next) => setUser(next));
  }, []);

  async function loadData() {
    if (!db || !user || user.uid !== ADMIN_UID) return;
    setBusy(true);
    try {
      const [employeeSnap, leaveSnap] = await Promise.all([
        getDocs(collection(db, 'employees')),
        getDocs(query(collection(db, 'leave_records'), where('year', '==', year))),
      ]);
      setEmployees(employeeSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Employee,'id'>) })));
      setLeaves(leaveSnap.docs.map(d => d.data() as Leave));
      setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'ডেটা লোড করা যায়নি'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void loadData(); }, [user, year]);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!auth) return;
    setBusy(true); setMessage('');
    try { await signInWithEmailAndPassword(auth, email.trim(), password); }
    catch { setMessage(t('ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।','Incorrect email or password.')); }
    finally { setBusy(false); }
  }
  async function addEmployee(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!db) return;
    const card = employeeForm.cardNumber.trim();
    if (!card || !employeeForm.name.trim()) return setMessage(t('কার্ড নম্বর ও নাম লিখুন।','Enter card number and name.'));
    if (employees.some(x => x.cardNumber.toLowerCase() === card.toLowerCase())) return setMessage(t('এই কার্ড নম্বর আগে যোগ করা হয়েছে।','This card number already exists.'));
    setBusy(true);
    try {
      await addDoc(collection(db, 'employees'), { cardNumber: card, name: employeeForm.name.trim(), section: employeeForm.section.trim(), createdAt: new Date().toISOString() });
      setEmployeeForm({cardNumber:'',name:'',section:''}); setMessage(t('কর্মচারী যোগ হয়েছে।','Employee added.')); await loadData();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Save failed'); }
    finally { setBusy(false); }
  }
  async function addLeave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!db) return;
    const employee = employees.find(x => x.cardNumber.toLowerCase() === leaveForm.cardNumber.trim().toLowerCase());
    const days = Number(leaveForm.days); const month = Number(leaveForm.month);
    if (!employee) return setMessage(t('কার্ড নম্বর পাওয়া যায়নি।','Employee card number not found.'));
    if (!Number.isFinite(days) || days <= 0 || days > 31) return setMessage(t('ছুটির দিন সঠিকভাবে লিখুন।','Enter a valid number of days.'));
    const used = leaves.filter(x => x.employeeId === employee.id && x.type === leaveForm.type).reduce((sum,x) => sum + x.days, 0);
    const quota = leaveForm.type === 'CL' ? 10 : leaveForm.type === 'SL' ? 14 : Infinity;
    if (used + days > quota) return setMessage(t(`বার্ষিক ${leaveForm.type} সীমা ${quota} দিন। ইতিমধ্যে ${used} দিন নেওয়া হয়েছে।`, `Annual ${leaveForm.type} limit is ${quota} days; ${used} already used.`));
    setBusy(true);
    try {
      await addDoc(collection(db, 'leave_records'), { employeeId: employee.id, cardNumber: employee.cardNumber, year, month, type: leaveForm.type, days, createdAt: new Date().toISOString() });
      setLeaveForm({...leaveForm, days:'1'}); setMessage(t('ছুটির তথ্য সংরক্ষণ হয়েছে।','Leave saved.')); await loadData();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Save failed'); }
    finally { setBusy(false); }
  }

  const matched = useMemo(() => {
    const terms = search.split(/[\s,،;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    if (!terms.length) return employees;
    return employees.filter(e => terms.some(term => e.cardNumber.toLowerCase().includes(term) || e.name.toLowerCase().includes(term)));
  }, [employees, search]);
  function totals(employeeId: string, type: Leave['type'], month?: number) {
    return leaves.filter(x => x.employeeId === employeeId && x.type === type && (month === undefined || x.month === month)).reduce((sum,x) => sum + x.days, 0);
  }

  if (!firebaseReady) return <main className="center"><section className="panel"><ShieldCheck size={42}/><h1>Firebase Setup Required</h1><p>প্রজেক্টের মূল ফোল্ডারে .env ফাইল তৈরি করে .env.example-এর তথ্য পূরণ করুন। তারপর GitHub Secrets সেট করুন।</p></section></main>;
  if (!user) return <main className="center"><form className="login panel" onSubmit={login}><div className="brand-icon"><CalendarDays/></div><h1>Worker Leave</h1><p>{t('ছুটি ব্যবস্থাপনা সিস্টেম','Leave Management System')}</p><label>{t('ইমেইল','Email')}<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label><label>{t('পাসওয়ার্ড','Password')}<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label><button className="primary" disabled={busy}>{busy ? '...' : t('লগইন','Sign in')}</button>{message && <p className="error">{message}</p>}</form></main>;
  if (user.uid !== ADMIN_UID) return <main className="center"><section className="panel"><ShieldCheck/><h2>{t('অনুমতি নেই','Access denied')}</h2><p>{t('এই অ্যাকাউন্টটি Admin নয়।','This account is not the administrator.')}</p><button onClick={()=>auth && void signOut(auth)}>{t('লগআউট','Sign out')}</button></section></main>;

  return <div className="app-shell"><header className="topbar"><div className="brand"><div className="brand-icon"><CalendarDays/></div><div><strong>Worker Leave</strong><small>{t('কর্মচারী ছুটি ব্যবস্থাপনা','Employee Leave Management')}</small></div></div><div className="actions"><button className="light" onClick={()=>setLang(lang==='bn'?'en':'bn')}><Languages size={17}/>{lang==='bn'?'English':'বাংলা'}</button><button className="light" onClick={()=>auth && void signOut(auth)}><LogOut size={17}/>{t('লগআউট','Logout')}</button></div></header>
    <main className="content"><div className="page-heading"><div><span className="eyebrow">ADMIN DASHBOARD</span><h1>{t('ড্যাশবোর্ড','Dashboard')}</h1><p>{t('কর্মচারী ও বার্ষিক ছুটির হিসাব পরিচালনা করুন।','Manage employees and annual leave records.')}</p></div><div className="year-select"><label>{t('বছর','Year')}</label><select value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:7},(_,i)=>new Date().getFullYear()-3+i).map(y=><option key={y}>{y}</option>)}</select></div></div>
    {message && <div className="notice"><span>{message}</span><button onClick={()=>setMessage('')}>×</button></div>}
    <section className="stats"><article className="stat"><Users/><div><span>{t('মোট কর্মচারী','Total employees')}</span><b>{employees.length}</b></div></article><article className="stat"><CalendarDays/><div><span>{t('মোট CL ব্যবহৃত','CL used')}</span><b>{leaves.filter(x=>x.type==='CL').reduce((s,x)=>s+x.days,0)} <small>/ {employees.length*10}</small></b></div></article><article className="stat"><CalendarDays/><div><span>{t('মোট SL ব্যবহৃত','SL used')}</span><b>{leaves.filter(x=>x.type==='SL').reduce((s,x)=>s+x.days,0)} <small>/ {employees.length*14}</small></b></div></article></section>
    <section className="forms-grid"><form className="panel" onSubmit={addEmployee}><div className="section-title"><span className="round-icon"><Plus/></span><div><h2>{t('নতুন কর্মচারী','Add employee')}</h2><p>{t('কর্মচারীর তথ্য যোগ করুন','Enter employee details')}</p></div></div><label>{t('কার্ড নম্বর','Card number')}<input value={employeeForm.cardNumber} onChange={e=>setEmployeeForm({...employeeForm,cardNumber:e.target.value})} placeholder="e.g. 10025" required /></label><label>{t('কর্মচারীর নাম','Employee name')}<input value={employeeForm.name} onChange={e=>setEmployeeForm({...employeeForm,name:e.target.value})} required /></label><label>{t('বিভাগ / সেকশন','Department / Section')}<input value={employeeForm.section} onChange={e=>setEmployeeForm({...employeeForm,section:e.target.value})} /></label><button className="primary" disabled={busy}><Plus size={17}/>{t('কর্মচারী যোগ করুন','Add employee')}</button></form>
    <form className="panel" onSubmit={addLeave}><div className="section-title"><span className="round-icon"><CalendarDays/></span><div><h2>{t('ছুটির তথ্য যোগ করুন','Add leave')}</h2><p>{t('মাসভিত্তিক ছুটি রেকর্ড করুন','Record monthly leave')}</p></div></div><label>{t('কার্ড নম্বর','Card number')}<input value={leaveForm.cardNumber} onChange={e=>setLeaveForm({...leaveForm,cardNumber:e.target.value})} required /></label><div className="two-cols"><label>{t('মাস','Month')}<select value={leaveForm.month} onChange={e=>setLeaveForm({...leaveForm,month:e.target.value})}>{MONTHS.map((m,i)=><option key={m} value={i+1}>{lang==='bn'?m:EN_MONTHS[i]}</option>)}</select></label><label>{t('ছুটির ধরন','Leave type')}<select value={leaveForm.type} onChange={e=>setLeaveForm({...leaveForm,type:e.target.value as Leave['type']})}><option value="CL">CL</option><option value="SL">SL</option><option value="A">A - {t('অনুপস্থিতি','Absent')}</option></select></label></div><label>{t('দিনের সংখ্যা','Number of days')}<input type="number" min="0.5" max="31" step="0.5" value={leaveForm.days} onChange={e=>setLeaveForm({...leaveForm,days:e.target.value})} required /></label><button className="primary" disabled={busy}><Plus size={17}/>{t('ছুটি সংরক্ষণ করুন','Save leave')}</button></form></section>
    <section className="panel records"><div className="records-head"><div className="section-title"><span className="round-icon"><Users/></span><div><h2>{t('কর্মচারীর ছুটির হিসাব','Employee leave records')}</h2><p>{t('কার্ড নম্বর, নাম বা একাধিক নম্বর দিয়ে খুঁজুন','Search by card number, name or multiple numbers')}</p></div></div><button className="light" onClick={()=>void loadData()} disabled={busy}><RefreshCw size={16}/>{t('রিফ্রেশ','Refresh')}</button></div><div className="search-row"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t('কার্ড নম্বর / নাম লিখুন; একাধিক নম্বর কমা বা স্পেস দিয়ে আলাদা করুন','Enter card numbers / names separated by comma or space')}/></div><div className="table-wrap"><table><thead><tr><th>{t('কার্ড নম্বর','Card no.')}</th><th>{t('নাম','Name')}</th><th>{t('বিভাগ','Section')}</th>{MONTHS.map((m,i)=><th key={m}>{lang==='bn'?m:EN_MONTHS[i].slice(0,3)}</th>)}<th>CL</th><th>SL</th><th>A</th></tr></thead><tbody>{matched.map(emp=><tr key={emp.id}><td className="card-number">{emp.cardNumber}</td><td>{emp.name}</td><td>{emp.section||'—'}</td>{MONTHS.map((m,i)=><td key={m}><span className="month-cell">{(['CL','SL','A'] as const).map(type=>{const v=totals(emp.id,type,i+1);return v?`${type}:${v}`:null}).filter(Boolean).join(' ')||'—'}</span></td>)}<td>{totals(emp.id,'CL')} / 10</td><td>{totals(emp.id,'SL')} / 14</td><td>{totals(emp.id,'A')}</td></tr>)}{matched.length===0&&<tr><td colSpan={18} className="empty">{t('কোনো কর্মচারী পাওয়া যায়নি।','No employees found.')}</td></tr>}</tbody></table></div><div className="table-footer"><span>{t('দেখানো হচ্ছে','Showing')} {matched.length} / {employees.length} {t('জন','employees')}</span><button className="light" onClick={()=>window.print()}><Printer size={16}/>{t('প্রিন্ট','Print')}</button></div></section>
    <footer>Worker Leave Management · {year}</footer></main></div>;
}
