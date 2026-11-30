import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "firebase/auth";
import type { User } from "firebase/auth";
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

  async function login(e: FormEvent) {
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

  async function searchCards(e?: FormEvent) {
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

  async function saveEmployee(e: FormEvent) {
    e.preventDefault(); setMessage("");
    const cardNumber = employeeForm.cardNumber.trim();
    if (!cardNumber || !employeeForm.name.trim()) { setMessage(t("Card number and name are required.", "কার্ড নম্বর ও নাম আবশ্যক।")); return; }
    try {
      await setDoc(doc(db, "employees", cardNumber), {
        cardNumber, name: employeeForm.name.trim(), section: employeeForm.section.trim(),
        updatedAt: serverTimestamp(), createdAt: serverTimestamp()
      }, { merge: true });
