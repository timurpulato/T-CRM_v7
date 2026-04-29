import React, { useState, useEffect, useRef } from "react";
import { collection, query, orderBy, onSnapshot, limit, doc, updateDoc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { db, auth, googleProvider } from "./lib/firebase";
import { 
  Send, 
  MessageCircle, 
  MoreVertical, 
  Search, 
  Bot, 
  Instagram, 
  Facebook,
  Users, 
  LayoutDashboard, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Phone, 
  MapPin, 
  Calendar,
  MoreHorizontal,
  ChevronRight,
  LogOut,
  UserPlus,
  Trash2,
  ShieldCheck,
  UserCheck,
  Zap,
  TrendingUp,
  Target,
  BarChart3,
  PieChart as PieChartIcon
} from "lucide-react";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell, 
  PieChart, 
  Pie,
  LineChart,
  Line,
  Legend
} from 'recharts';
import { motion, AnimatePresence } from "motion/react";

type View = "dashboard" | "chats" | "leads" | "staff";

interface UserProfile {
  fullName: string;
  phone: string;
  age: string;
  address: string;
  role: string;
  isComplete: boolean;
}

interface Lead {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  age: string;
  direction?: string;
  status: "new" | "negotiating" | "won" | "lost" | "interview";
  platform: "telegram" | "facebook_form" | "manual" | "facebook" | "webhook";
  source: string;
  comment?: string;
  operatorId?: string;
  operatorName?: string;
  createdAt: any;
  updatedAt: any;
}

interface Chat {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  lastMessage: string;
  platform: "telegram";
  unreadCount?: number;
  leadId?: string;
  updatedAt: any;
}

interface Message {
  id: string;
  text: string;
  sender: "admin" | "user";
  platform: string;
  chatId: string;
  timestamp: any;
}

interface Operator {
  id: string;
  name: string;
  phone: string;
  age: string;
  address: string;
  role: string;
  activeLeads: number;
  wonLeads: number;
}

const statusLabels: Record<Lead["status"], { label: string; color: string; bg: string }> = {
  new: { label: "Yangi", color: "text-blue-600", bg: "bg-blue-50" },
  negotiating: { label: "Muzokara", color: "text-indigo-600", bg: "bg-indigo-50" },
  interview: { label: "Suhbatga yozildi", color: "text-amber-600", bg: "bg-amber-50" },
  won: { label: "Yutilgan", color: "text-emerald-600", bg: "bg-emerald-50" },
  lost: { label: "Yutqazilgan", color: "text-slate-600", bg: "bg-slate-100" },
} as any;

const formatUzbekDate = (date: Date) => {
  const months = [
    "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
    "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"
  ];
  return `${date.getDate()}-${months[date.getMonth()]}`;
};

export default function App() {
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [onboardingForm, setOnboardingForm] = useState({ fullName: "", phone: "", age: "", address: "", role: "" });
  
  const [chats, setChats] = useState<Chat[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [botStatus, setBotStatus] = useState<any>(null);
  const [showAddLead, setShowAddLead] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [editingOperator, setEditingOperator] = useState<Operator | null>(null);
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaffForm, setNewStaffForm] = useState({ email: "", fullName: "", phone: "", age: "", address: "", role: "operator" });
  const [leadToDelete, setLeadToDelete] = useState<string | null>(null);
  const [operatorFilter, setOperatorFilter] = useState<string | null>(null);
  const [showCommentModal, setShowCommentModal] = useState<Lead | null>(null);
  const [commentText, setCommentText] = useState("");
  const [showOperatorSelect, setShowOperatorSelect] = useState(false);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // password is no longer required as we use Google Login exclusively
        body: JSON.stringify({ ...newStaffForm, password: Math.random().toString(36).slice(-10) }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Xodim qo'shib bo'lmadi");
      }
      alert("Xodim muvaffaqiyatli qo'shildi! Endi u o'zining google emaili orqali kirib profilini tasdiqlashi mumkin.");
      setShowAddStaff(false);
      setNewStaffForm({ email: "", fullName: "", phone: "", dob: "", address: "", role: "operator" });
    } catch (err: any) {
      alert(`Xatolar: ${err.message}`);
    }
  };
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [newLead, setNewLead] = useState({ fullName: "", phone: "", address: "", age: "", direction: "", operatorId: "", source: "Manual" });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const processedOperators: Operator[] = (Array.from(
    operators
      .filter(op => {
        const name = op.name.toLowerCase();
        return name !== "alfredo" && name !== "timur pulatov";
      })
      .reduce((acc: Map<string, Operator>, current: Operator) => {
        const name = current.name.trim();
        const existing = acc.get(name);
        
        // Calculate true stats for this specific operator document ID from leads array
        const opLeads = leads.filter(l => l.operatorId === current.id);
        const wonCount = opLeads.filter(l => l.status === 'won').length;
        const activeCount = opLeads.filter(l => l.status !== 'won' && l.status !== 'lost').length;

        if (existing) {
          acc.set(name, {
            ...current,
            activeLeads: (existing.activeLeads || 0) + activeCount,
            wonLeads: (existing.wonLeads || 0) + wonCount
          });
        } else {
          acc.set(name, {
            ...current,
            activeLeads: activeCount,
            wonLeads: wonCount
          });
        }
        return acc;
      }, new Map<string, Operator>())
      .values()
  ) as Operator[]).sort((a, b) => (b.wonLeads || 0) - (a.wonLeads || 0));

  const filteredLeads = leads.filter(l => {
    if (!operatorFilter) return true;
    const selectedOp = processedOperators.find(op => op.id === operatorFilter);
    if (!selectedOp) return l.operatorId === operatorFilter;
    
    // Match by name to handle collapsed duplicates
    const sharingNameIds = operators
      .filter(o => o.name === selectedOp.name)
      .map(o => o.id);
      
    return sharingNameIds.includes(l.operatorId || '');
  });

  const isAdminEmail = user?.email === "timurpulatov29@gmail.com";

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const profileRef = doc(db, "users", u.uid);
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          const profile = snap.data() as UserProfile;
          setUserProfile(profile);
          if (!profile.isComplete) setShowOnboarding(true);
        } else {
          setShowOnboarding(true);
          setOnboardingForm(prev => ({ 
            ...prev, 
            fullName: u.displayName || "", 
            role: u.email === "timurpulatov29@gmail.com" ? "admin" : "" 
          }));
        }
      }
      setLoadingAuth(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const handleGlobalClick = () => setOpenMenuId(null);
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Login bug:", err);
    }
  };

  const handleOnboardingSubmit = async () => {
    if (!user) return;
    try {
      const profile = { ...onboardingForm, isComplete: true };
      await setDoc(doc(db, "users", user.uid), profile);
      setUserProfile(profile);
      setShowOnboarding(false);
      
      // Also add as operator if they are an operator
      if (profile.role === 'operator' || profile.role === 'manager') {
        await setDoc(doc(db, "operators", user.uid), {
          name: profile.fullName,
          phone: profile.phone,
          age: profile.age,
          role: profile.role,
          activeLeads: 0,
          wonLeads: 0,
          address: profile.address
        }, { merge: true });
      }
    } catch (err) {
      console.error("Profile save error:", err);
    }
  };

  const activeChat = chats.find(c => c.id === activeChatId);

  // Fetch bot status
  useEffect(() => {
    fetch("/api/bot-status")
      .then(async res => {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          return res.json();
        }
        return null;
      })
      .then(data => {
        if (data) setBotStatus(data);
      })
      .catch(err => console.error("Bot status error:", err));
  }, []);

  // Fetch Operators
  useEffect(() => {
    const q = collection(db, "operators");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ops = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Operator[];
      setOperators(ops);
    });
    return () => unsubscribe();
  }, []);

  // Fetch all chats
  useEffect(() => {
    const q = query(collection(db, "chats"), orderBy("updatedAt", "desc"), limit(50));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const chatList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Chat[];
      setChats(chatList.filter(c => c.platform === "telegram"));
    });
    return () => unsubscribe();
  }, []);

  // Mark as read when opening chat
  useEffect(() => {
    if (activeChatId) {
      fetch(`/api/chats/${activeChatId}/read`, { method: "POST" });
    }
  }, [activeChatId]);

  // Fetch all leads
  useEffect(() => {
    const q = query(collection(db, "leads"), orderBy("updatedAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Lead[];
      setLeads(leadList);
    });
    return () => unsubscribe();
  }, []);

  // Fetch messages for active chat
  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, "chats", activeChatId, "messages"),
      orderBy("timestamp", "asc")
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[];
      setMessages(msgList);
    });
    return () => unsubscribe();
  }, [activeChatId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Horizontal Scroll Helper (Alt + Middle Click / Alt + Wheel)
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (e.altKey) {
        const main = document.querySelector('main');
        if (main) {
          e.preventDefault();
          main.scrollLeft += e.deltaY;
        }
      }
    };

    let isPanning = false;
    let startX = 0;
    let scrollStartX = 0;

    const handleMouseDown = (e: MouseEvent) => {
      // Middle Mouse Button is button 1
      if (e.button === 1 && e.altKey) {
        const main = document.querySelector('main');
        if (main) {
          isPanning = true;
          startX = e.pageX;
          scrollStartX = main.scrollLeft;
          main.style.cursor = 'grabbing';
          main.style.userSelect = 'none';
          e.preventDefault();
        }
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isPanning) return;
      const main = document.querySelector('main');
      if (main) {
        const x = e.pageX;
        const walk = (x - startX) * 1.5;
        main.scrollLeft = scrollStartX - walk;
      }
    };

    const handleMouseUp = () => {
      if (isPanning) {
        isPanning = false;
        const main = document.querySelector('main');
        if (main) {
          main.style.cursor = '';
          main.style.userSelect = '';
        }
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || !activeChatId || isSending || !activeChat) return;

    setIsSending(true);
    const textToSend = inputText;
    setInputText("");

    try {
      const response = await fetch("/api/send-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          chatId: activeChatId, 
          text: textToSend,
          platform: activeChat.platform
        }),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Failed");
      }
    } catch (error: any) {
      console.error(error);
      alert(`Xabarni yuborib bo'lmadi: ${error.message}`);
    } finally {
      setIsSending(false);
    }
  };

  const [isUpdating, setIsUpdating] = useState<string | null>(null);

  const updateLeadStatus = async (leadId: string, newStatus: Lead["status"]) => {
    setIsUpdating(leadId);
    try {
      const response = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || "Statusni o'zgartirib bo'lmadi");
      }
    } catch (err: any) {
      console.error("Status update error:", err);
      alert(`Xatolik: ${err.message}`);
    } finally {
      setIsUpdating(null);
    }
  };

  const updateLeadInfo = async (leadId: string, data: Partial<Lead>) => {
    setIsUpdating(leadId);
    try {
      // Clean up data to only send relevant fields
      const cleanData = {
        fullName: data.fullName,
        phone: data.phone,
        address: data.address,
        age: data.age,
        direction: data.direction,
        status: data.status,
        operatorId: data.operatorId,
        operatorName: data.operatorName,
        comment: data.comment,
        source: data.source
      };

      const response = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Ma'lumotlarni saqlab bo'lmadi");
      }
    } catch (err: any) {
      console.error("Info update error:", err);
      alert(`Xatolik: ${err.message}`);
    } finally {
      setIsUpdating(null);
    }
  };

  const deleteLead = async (leadId: string) => {
    try {
      const response = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("O'chirishda xatolik");
      setLeadToDelete(null);
    } catch (err) {
      console.error("Delete error:", err);
      alert("O'chirishda xatolik yuz berdi");
    }
  };

  if (loadingAuth) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-900">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-900 p-6">
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white p-10 rounded-[3rem] shadow-2xl max-w-sm w-full text-center">
          <div className="w-20 h-20 bg-indigo-500 rounded-3xl mx-auto mb-8 flex items-center justify-center shadow-2xl shadow-indigo-500/30 rotate-3">
            <Bot className="text-white w-10 h-10 -rotate-3" />
          </div>
          <h1 className="text-3xl font-black text-slate-900 mb-2 tracking-tight">CRM Tizimi</h1>
          <p className="text-slate-400 mb-10 text-sm font-medium">Boshqaruv paneliga xush kelibsiz</p>
          
          <div className="space-y-4">
            <button 
              onClick={handleGoogleLogin}
              className="w-full bg-slate-900 text-white py-5 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl shadow-slate-900/10 active:scale-95"
            >
              <img src="https://www.google.com/favicon.ico" className="w-6 h-6" alt="G" />
              Google orqali kirish
            </button>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-relaxed px-4">
              Xavfsizlikni ta'minlash uchun faqat Google orqali kirish ruxsat etilgan.
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-900 overflow-hidden font-sans">
      {/* Onboarding Modal */}
      <AnimatePresence>
        {showOnboarding && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl">
              <h2 className="text-2xl font-black mb-2">Xush kelibsiz!</h2>
              <p className="text-slate-500 mb-8 text-sm">Davom etishdan avval ma'lumotlaringizni to'ldiring.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ismingiz</label>
                  <input value={onboardingForm.fullName} onChange={e => setOnboardingForm(f => ({...f, fullName: e.target.value}))} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon raqam</label>
                  <input value={onboardingForm.phone} onChange={e => setOnboardingForm(f => ({...f, phone: e.target.value}))} placeholder="+998..." className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Yoshingiz</label>
                  <input type="number" value={onboardingForm.age} onChange={e => setOnboardingForm(f => ({...f, age: e.target.value}))} placeholder="Masalan: 20" className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Manzilingiz</label>
                  <input value={onboardingForm.address} onChange={e => setOnboardingForm(f => ({...f, address: e.target.value}))} placeholder="Shahar, tuman, ko'cha..." className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Lavozim</label>
                  <select 
                    value={onboardingForm.role} 
                    onChange={e => setOnboardingForm(f => ({...f, role: e.target.value}))} 
                    className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100 appearance-none"
                  >
                    <option value="">Tanlang...</option>
                    {isAdminEmail && <option value="admin">Administrator</option>}
                    <option value="operator">Operator</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
              </div>

              <button 
                 disabled={!onboardingForm.role || !onboardingForm.fullName}
                onClick={handleOnboardingSubmit}
                className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold mt-10 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-600/20 active:scale-95 disabled:opacity-50"
              >
                Saqlash va Boshlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showAddStaff && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <button 
                onClick={() => setShowAddStaff(false)}
                className="absolute right-8 top-8 p-2 hover:bg-slate-100 rounded-full transition-colors"
              >
                <XCircle className="w-5 h-5 text-slate-400" />
              </button>
              <h2 className="text-2xl font-black mb-1">Yangi Xodim Qo'shish</h2>
              <p className="text-slate-500 mb-8 text-sm">Xodim uchun login va parol yarating.</p>
              
              <form onSubmit={handleCreateStaff} className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Google Email</label>
                  <input type="email" required value={newStaffForm.email} onChange={e => setNewStaffForm({...newStaffForm, email: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" placeholder="user@gmail.com" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ism</label>
                  <input required value={newStaffForm.fullName} onChange={e => setNewStaffForm({...newStaffForm, fullName: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon</label>
                    <input value={newStaffForm.phone} onChange={e => setNewStaffForm({...newStaffForm, phone: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Yoshi</label>
                    <input type="number" value={newStaffForm.age} onChange={e => setNewStaffForm({...newStaffForm, age: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" placeholder="25" />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Manzil</label>
                  <input value={newStaffForm.address} onChange={e => setNewStaffForm({...newStaffForm, address: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Lavozim</label>
                  <select value={newStaffForm.role} onChange={e => setNewStaffForm({...newStaffForm, role: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100">
                     <option value="operator">Operator</option>
                     <option value="manager">Manager</option>
                  </select>
                </div>
                <button 
                  type="submit"
                  className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold mt-4 hover:bg-black transition-all active:scale-95"
                >
                  Xodimni yaratish
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editingOperator && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl relative">
              <button 
                onClick={() => setEditingOperator(null)}
                className="absolute right-8 top-8 p-2 hover:bg-slate-100 rounded-full transition-colors"
              >
                <XCircle className="w-5 h-5 text-slate-400" />
              </button>
              <h2 className="text-2xl font-black mb-1">Xodim Ma'lumotlari</h2>
              <p className="text-slate-500 mb-8 text-sm">Xodim shaxsiy ma'lumotlarini tahrirlash.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ism</label>
                  <input value={editingOperator.name} onChange={e => setEditingOperator({...editingOperator, name: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon</label>
                  <input value={editingOperator.phone} onChange={e => setEditingOperator({...editingOperator, phone: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Yoshi</label>
                  <input type="number" value={editingOperator.age} onChange={e => setEditingOperator({...editingOperator, age: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Manzil</label>
                  <input value={editingOperator.address} onChange={e => setEditingOperator({...editingOperator, address: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Lavozim</label>
                  <select value={editingOperator.role} onChange={e => setEditingOperator({...editingOperator, role: e.target.value})} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100">
                     <option value="operator">Operator</option>
                     <option value="manager">Manager</option>
                     {(isAdminEmail || editingOperator.role === 'admin') && <option value="admin">Administrator</option>}
                  </select>
                </div>
              </div>

              <button 
                onClick={async () => {
                  if (!editingOperator) return;
                  await setDoc(doc(db, "operators", editingOperator.id), editingOperator);
                  setEditingOperator(null);
                }}
                className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold mt-8 hover:bg-black transition-all active:scale-95"
              >
                Saqlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProfileModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl relative">
              <button 
                onClick={() => setShowProfileModal(false)}
                className="absolute right-8 top-8 p-2 hover:bg-slate-100 rounded-full transition-colors"
              >
                <XCircle className="w-5 h-5 text-slate-400" />
              </button>
              <h2 className="text-2xl font-black mb-1">Mening Profilim</h2>
              <p className="text-slate-500 mb-8 text-sm">Shaxsiy ma'lumotlaringizni tahrirlang.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ism</label>
                  <input value={userProfile?.fullName || ""} onChange={e => setUserProfile(p => p ? ({...p, fullName: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon</label>
                  <input value={userProfile?.phone || ""} onChange={e => setUserProfile(p => p ? ({...p, phone: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Yoshingiz</label>
                  <input type="number" value={userProfile?.age || ""} onChange={e => setUserProfile(p => p ? ({...p, age: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Manzil</label>
                  <input value={userProfile?.address || ""} onChange={e => setUserProfile(p => p ? ({...p, address: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
              </div>

              <button 
                onClick={async () => {
                  if(!user || !userProfile) return;
                  await setDoc(doc(db, "users", user.uid), userProfile);
                  setShowProfileModal(false);
                }}
                className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold mt-8 hover:bg-black transition-all active:scale-95"
              >
                O'zgarishlarni saqlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Deletion Confirmation Modal */}
      <AnimatePresence>
        {leadToDelete && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl text-center">
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Trash2 className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-black mb-2">Ishonchingiz komilmi?</h3>
              <p className="text-slate-500 text-sm mb-8">Ushbu lead butunlay o'chirib tashlanadi va buni qaytarib bo'lmaydi.</p>
              <div className="flex gap-3">
                <button onClick={() => setLeadToDelete(null)} className="flex-1 py-3 text-sm font-bold text-slate-400 hover:bg-slate-50 rounded-xl transition-all">Bekor qilish</button>
                <button onClick={() => deleteLead(leadToDelete)} className="flex-1 py-3 bg-red-500 text-white text-sm font-bold rounded-xl hover:bg-red-600 transition-all shadow-lg shadow-red-200">Ha, o'chirish</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCommentModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-[2.5rem] p-8 max-w-sm w-full shadow-2xl">
              <h3 className="text-xl font-black mb-1">Leadga izoh qoldirish</h3>
              <p className="text-slate-400 text-[10px] uppercase font-black tracking-widest mb-6">{showCommentModal.fullName}</p>
              
              <textarea 
                value={commentText} 
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Bu yerga lead haqida qisqacha ma'lumot yoki qo'ng'iroq natijasini yozing..."
                className="w-full h-32 bg-slate-50 border-none rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-amber-200 transition-all resize-none mb-6"
              />

              <div className="flex gap-3">
                <button onClick={() => setShowCommentModal(null)} className="flex-1 py-3 text-sm font-bold text-slate-400 hover:bg-slate-50 rounded-xl transition-all">Bekor qilish</button>
                <button 
                  onClick={async () => {
                    await updateLeadInfo(showCommentModal.id, { comment: commentText });
                    setShowCommentModal(null);
                  }} 
                  className="flex-1 py-3 bg-amber-500 text-white text-sm font-bold rounded-xl hover:bg-amber-600 transition-all shadow-lg shadow-amber-200"
                >
                  Saqlash
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showOperatorSelect && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-[2.5rem] p-8 max-w-sm w-full shadow-2xl">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-black">Operator bo'yicha filter</h3>
                <button onClick={() => setShowOperatorSelect(false)}><XCircle className="w-5 h-5 text-slate-300" /></button>
              </div>
              
              <div className="space-y-2 max-h-80 overflow-y-auto pr-2">
                <button 
                  onClick={() => { setOperatorFilter(null); setShowOperatorSelect(false); }}
                  className={`w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-all border ${!operatorFilter ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100'}`}
                >
                  Barchasi
                </button>
                {processedOperators.map(op => (
                  <button 
                    key={op.id}
                    onClick={() => { setOperatorFilter(op.id); setShowOperatorSelect(false); }}
                    className={`w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-all border ${operatorFilter === op.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100'}`}
                  >
                    {op.name}
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <nav className="w-20 lg:w-64 bg-slate-900 flex flex-col shrink-0">
        <div className="p-6 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-500 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Bot className="text-white w-6 h-6" />
            </div>
            <span className="hidden lg:block text-white font-black text-xl tracking-tighter uppercase italic">T-<span className="text-indigo-400">CRM</span></span>
          </div>
        </div>

        <div className="flex-1 px-3 space-y-1">
          <NavItem 
            active={activeView === 'dashboard'} 
            onClick={() => setActiveView('dashboard')}
            icon={<LayoutDashboard className="w-5 h-5" />}
            label="Dashboard"
          />
          <NavItem 
            active={activeView === 'chats'} 
            onClick={() => setActiveView('chats')}
            icon={<MessageCircle className="w-5 h-5" />}
            label="Chatlar"
            badge={chats.reduce((acc, c) => acc + (c.unreadCount || 0), 0) || undefined}
          />
          <NavItem 
            active={activeView === 'leads'} 
            onClick={() => setActiveView('leads')}
            icon={<Users className="w-5 h-5" />}
            label="Leadlar"
            badge={leads.length > 0 ? leads.length : undefined}
          />
          <NavItem 
            active={activeView === 'staff'} 
            onClick={() => setActiveView('staff')}
            icon={<ShieldCheck className="w-5 h-5" />}
            label="Xodimlar"
          />
        </div>

        <div className="p-4 border-t border-slate-800">
          <div className="flex flex-col gap-2">
             <div className="flex items-center gap-2">
               <div onClick={() => setShowProfileModal(true)} className="flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800/50 transition-all cursor-pointer group border border-transparent hover:border-slate-700">
                  <UserCheck className="w-4 h-4 text-slate-500 group-hover:text-white" />
                  <span className="hidden lg:block text-[10px] font-bold text-slate-500 group-hover:text-white uppercase tracking-widest truncate">{userProfile?.fullName.split(' ')[0] || "Profil"}</span>
               </div>
               <div onClick={() => signOut(auth)} className="p-2.5 rounded-xl hover:bg-red-500/10 transition-all cursor-pointer group" title="Chiqish">
                  <LogOut className="w-4 h-4 text-red-500/40 group-hover:text-red-500" />
               </div>
             </div>

            <div className="flex items-center gap-2 mt-1 px-3 opacity-30">
              <div className={`w-1 h-1 rounded-full ${botStatus?.username ? "bg-emerald-500" : "bg-slate-500"}`}></div>
              <span className="hidden lg:block text-[8px] text-slate-400 font-bold uppercase truncate tracking-tight">TG Bot: {botStatus?.username || "OFF"}</span>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col overflow-x-auto overflow-y-hidden bg-slate-50 relative">
        <AnimatePresence mode="wait">
          {activeView === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="p-8 h-full overflow-y-auto"
            >
              <header className="mb-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">T-CRM Dashboard</h1>
                  <p className="text-slate-500 mt-1">Sotuvlar va leadlar ko'rsatkichi tahlili.</p>
                </div>
                <div className="flex items-center gap-3 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
                   <div className="flex flex-col px-3 border-r border-slate-100">
                      <span className="text-[10px] font-black text-slate-400 uppercase">Konversiya</span>
                      <span className="text-sm font-black text-emerald-600">
                        {leads.length > 0 ? ((leads.filter(l => l.status === 'won').length / leads.length) * 100).toFixed(1) : 0}%
                      </span>
                   </div>
                   <div className="flex flex-col px-3">
                      <span className="text-[10px] font-black text-slate-400 uppercase">Yangi Leadlar</span>
                      <span className="text-sm font-black text-blue-600">
                         {leads.filter(l => {
                           const today = new Date();
                           const leadDate = l.createdAt?.toDate();
                           return leadDate && leadDate.toDateString() === today.toDateString();
                         }).length}
                      </span>
                   </div>
                </div>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
                <StatsCard 
                  title="Hammasi" 
                  value={leads.length} 
                  color="bg-slate-900" 
                  icon={<Users className="w-5 h-5 text-white" />}
                  trend="+12%"
                />
                <StatsCard 
                  title="Yangi" 
                  value={leads.filter(l => l.status === 'new').length} 
                  color="bg-blue-600" 
                  icon={<Zap className="w-5 h-5 text-white" />}
                  trend="Arizalar"
                />
                <StatsCard 
                  title="Suhbat" 
                  value={leads.filter(l => l.status === 'interview').length} 
                  color="bg-amber-500" 
                  icon={<Calendar className="w-5 h-5 text-white" />}
                  trend="Suhbatlar"
                />
                <StatsCard 
                  title="Won/Lost" 
                  value={`${leads.filter(l => l.status === 'won').length} / ${leads.filter(l => l.status === 'lost').length}`} 
                  color="bg-slate-700" 
                  icon={<BarChart3 className="w-5 h-5 text-white" />}
                  trend="Statistika"
                />
              </div>

              <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-200 mb-10 overflow-hidden">
                <div className="flex items-center justify-between mb-8">
                   <div>
                      <h3 className="font-black text-xl text-slate-900 tracking-tight">Operatorlar Statistikasi</h3>
                      <p className="text-xs text-slate-400 font-bold uppercase mt-1">To'liq tahlil</p>
                   </div>
                   <Users className="w-5 h-5 text-slate-300" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {processedOperators.map(op => {
                    // Match all IDs for this operator name to get accurate stats
                    const sharingNameIds = operators
                      .filter(o => o.name === op.name)
                      .map(o => o.id);

                    const opLeads = leads.filter(l => sharingNameIds.includes(l.operatorId || ''));
                    const won = opLeads.filter(l => l.status === 'won').length;
                    const lost = opLeads.filter(l => l.status === 'lost').length;
                    const interview = opLeads.filter(l => l.status === 'interview').length;
                    const totalNegotiating = opLeads.filter(l => l.status === 'negotiating' || l.status === 'new').length;
                    const conversion = opLeads.length > 0 ? (won / opLeads.length * 100).toFixed(1) : 0;
                    
                    return (
                      <div key={op.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center font-bold text-indigo-500 text-xs">
                             {op.name[0]}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-800 truncate">{op.name}</p>
                            <p className="text-[9px] font-black uppercase text-slate-400 tracking-tighter">Konversiya: {conversion}%</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                           <div className="text-center">
                              <p className="text-[8px] font-black uppercase text-slate-400">Yutdi</p>
                              <p className="text-sm font-black text-emerald-600">{won}</p>
                           </div>
                           <div className="text-center">
                              <p className="text-[8px] font-black uppercase text-slate-400">Yutqazdi</p>
                              <p className="text-sm font-black text-red-500">{lost}</p>
                           </div>
                           <div className="text-center">
                              <p className="text-[8px] font-black uppercase text-slate-400">Jarayon</p>
                              <p className="text-sm font-black text-blue-500">{totalNegotiating}</p>
                           </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 mb-10">
                {/* Platform Distribution */}
                <div className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-200">
                   <div className="flex items-center justify-between mb-8">
                      <div>
                        <h3 className="font-black text-xl text-slate-900 tracking-tight">Manbalar bo'yicha</h3>
                        <p className="text-xs text-slate-400 font-bold uppercase mt-1">Leadlar qayerdan kelmoqda</p>
                      </div>
                      <PieChartIcon className="w-5 h-5 text-slate-300" />
                   </div>
                   <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                         <PieChart>
                            <Pie
                              data={[
                                { name: 'Telegram Bot', value: leads.filter(l => l.platform === 'telegram').length, color: '#0ea5e9' },
                                { name: 'Facebook Ads', value: leads.filter(l => ['facebook_form', 'facebook'].includes(l.platform)).length, color: '#4f46e5' },
                                { name: 'Manual', value: leads.filter(l => l.platform === 'manual').length, color: '#64748b' },
                                { name: 'Webhook', value: leads.filter(l => l.platform === 'webhook').length, color: '#8b5cf6' },
                              ].filter(d => d.value > 0)}
                              cx="50%"
                              cy="50%"
                              innerRadius={60}
                              outerRadius={80}
                              paddingAngle={5}
                              dataKey="value"
                            >
                              {(leads.length > 0 ? [
                                { name: 'Telegram Bot', value: leads.filter(l => l.platform === 'telegram').length, color: '#0ea5e9' },
                                { name: 'Facebook Ads', value: leads.filter(l => ['facebook_form', 'facebook'].includes(l.platform)).length, color: '#4f46e5' },
                                { name: 'Manual', value: leads.filter(l => l.platform === 'manual').length, color: '#64748b' },
                                { name: 'Webhook', value: leads.filter(l => l.platform === 'webhook').length, color: '#8b5cf6' },
                              ] : []).map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip 
                               contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                            />
                            <Legend verticalAlign="bottom" height={36}/>
                         </PieChart>
                      </ResponsiveContainer>
                   </div>
                </div>

                {/* Status Distribution Bar Chart */}
                <div className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-200">
                   <div className="flex items-center justify-between mb-8">
                      <div>
                        <h3 className="font-black text-xl text-slate-900 tracking-tight">Statuslar tahlili</h3>
                        <p className="text-xs text-slate-400 font-bold uppercase mt-1">Leadlar oqimi holati</p>
                      </div>
                      <BarChart3 className="w-5 h-5 text-slate-300" />
                   </div>
                   <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                         <BarChart data={Object.entries(statusLabels).map(([key, info]) => ({
                            name: info.label,
                            count: leads.filter(l => l.status === key).length,
                            color: info.bg.replace('bg-', '') // approximate color mapping logic
                         }))}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis 
                               dataKey="name" 
                               axisLine={false} 
                               tickLine={false} 
                               tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                            />
                            <YAxis 
                               axisLine={false} 
                               tickLine={false} 
                               tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                            />
                            <Tooltip 
                               cursor={{ fill: '#f8fafc' }}
                               contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                            />
                            <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                               {Object.entries(statusLabels).map((entry, index) => (
                                 <Cell 
                                   key={`cell-${index}`} 
                                   fill={entry[0] === 'won' ? '#10b981' : entry[0] === 'lost' ? '#64748b' : '#6366f1'} 
                                 />
                               ))}
                            </Bar>
                         </BarChart>
                      </ResponsiveContainer>
                   </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pb-10">
                <div className="lg:col-span-2 bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-200">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="font-black text-xl tracking-tight">Oxirgi Leadlar</h3>
                    <button onClick={() => setActiveView('leads')} className="text-xs font-black text-indigo-600 uppercase tracking-widest hover:underline">Sarlash</button>
                  </div>
                  <div className="space-y-3">
                    {leads.slice(0, 7).map(lead => (
                      <div key={lead.id} className="flex items-center justify-between p-4 bg-slate-50/50 hover:bg-slate-50 rounded-2xl transition-all border border-transparent hover:border-slate-100">
                        <div className="flex items-center gap-4">
                          <div className={`w-12 h-12 rounded-[1rem] flex items-center justify-center font-black text-lg ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                            {lead.fullName?.[0] || 'L'}
                          </div>
                          <div>
                            <p className="font-black text-slate-800">{lead.fullName}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                               {lead.platform === 'telegram' ? <Bot className="w-3 h-3 text-sky-500" /> : <Instagram className="w-3 h-3 text-pink-500" />}
                               <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">{lead.source}</p>
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                           <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                             {statusLabels[lead.status].label}
                           </span>
                           <p className="text-[9px] text-slate-400 font-bold mt-1 uppercase tracking-tighter italic">
                             {lead.createdAt?.toDate() ? formatUzbekDate(lead.createdAt.toDate()) : "---"}
                           </p>
                        </div>
                      </div>
                    ))}
                    {leads.length === 0 && (
                      <div className="text-center py-10 text-slate-300">
                         <Target className="w-12 h-12 mx-auto mb-3 opacity-20" />
                         <p className="font-bold text-sm">Hali leadlar yo'q</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeView === 'chats' && (
            <motion.div 
               key="chats"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="flex h-full"
            >
              <aside className="w-80 border-r border-slate-200 flex flex-col bg-white">
                <div className="p-4 border-b border-slate-100">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input type="text" placeholder="Qidirish..." className="w-full bg-slate-100 border-none rounded-xl py-2 pl-10 pr-4 text-sm focus:ring-2 focus:ring-indigo-100 outline-none" />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {chats.map(chat => (
                    <button
                      key={chat.id}
                      onClick={() => setActiveChatId(chat.id)}
                      className={`w-full p-4 flex flex-col transition-all border-b border-slate-50 hover:bg-slate-50 text-left ${activeChatId === chat.id ? 'bg-indigo-50/50' : ''}`}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <div className="flex items-center gap-2 truncate pr-2">
                          <MessageCircle className="w-3 h-3 text-blue-500 shrink-0" />
                          <span className="font-bold text-sm text-slate-900 truncate">{chat.firstName} {chat.lastName}</span>
                          {(chat.unreadCount || 0) > 0 && (
                            <span className="w-4 h-4 bg-red-500 text-white text-[8px] flex items-center justify-center rounded-full font-black animate-pulse">
                              {chat.unreadCount}
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] text-slate-400 font-bold">{chat.updatedAt?.toDate().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate pl-5">{chat.lastMessage}</p>
                    </button>
                  ))}
                </div>
              </aside>

              <div className="flex-1 flex flex-col">
                {activeChat ? (
                  <>
                    <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0">
                      <div className="flex items-center gap-3">
                         <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-bold text-indigo-400 border border-slate-200 relative">
                            {activeChat.firstName?.[0] || activeChat.firstName?.charAt(0) || '?'}
                            <div className="absolute -bottom-1 -right-1 bg-white p-0.5 rounded-full border border-slate-100">
                              {activeChat.platform === 'telegram' ? <MessageCircle className="w-3 h-3 text-blue-500" /> : <Instagram className="w-3 h-3 text-pink-500" />}
                            </div>
                         </div>
                         <div>
                            <h2 className="text-sm font-bold text-slate-800">{activeChat.firstName} {activeChat.lastName}</h2>
                            <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">{activeChat.platform}</p>
                         </div>
                      </div>
                    </header>
                    <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
                    {messages.map((msg) => (
                          <div
                            key={msg.id}
                            className={`flex ${msg.sender === "admin" ? "justify-end" : "justify-start"}`}
                          >
                            <div className={`max-w-[75%] px-4 py-3 rounded-[1.25rem] text-sm leading-relaxed shadow-sm transition-all ${msg.sender === "admin" ? "bg-slate-900 text-white rounded-tr-none" : "bg-white text-slate-800 border border-slate-100 rounded-tl-none"}`}>
                              <p className="whitespace-pre-wrap">{msg.text}</p>
                              <div className={`text-[9px] mt-1.5 opacity-40 font-bold ${msg.sender === "admin" ? "text-right" : "text-left"}`}>
                                {msg.timestamp?.toDate().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                              </div>
                            </div>
                          </div>
                   ))}
                      <div ref={messagesEndRef} />
                    </div>
                    <div className="p-4 bg-white border-t border-slate-200">
                       <form onSubmit={handleSendMessage} className="flex gap-2 max-w-4xl mx-auto">
                        <input
                          type="text"
                          value={inputText}
                          onChange={(e) => setInputText(e.target.value)}
                          placeholder="Habar yozing..."
                          className="flex-1 bg-slate-100 border-none rounded-xl text-sm px-4 focus:ring-2 focus:ring-indigo-100 outline-none"
                        />
                        <button disabled={!inputText.trim() || isSending} className="bg-indigo-600 text-white p-3 rounded-xl hover:bg-indigo-700 transition-all disabled:opacity-50">
                          <Send className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-300">
                    <MessageCircle className="w-16 h-16 opacity-10 mb-4" />
                    <p className="text-sm font-bold uppercase tracking-widest">Suhbatni boshlash uchun chatni tanlang</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeView === 'leads' && (
            <motion.div 
               key="leads"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="p-8 h-full overflow-y-auto"
            >
              <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                  <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">T-CRM Lead Management</h1>
                  <p className="text-slate-500 mt-1">Barcha mijozlar va statuslar nazorati.</p>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => setShowAddLead(true)} className="bg-indigo-600 text-white px-6 py-2 rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200">
                    + Yangi Lead Qo'shish
                  </button>
                </div>
              </header>

              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 text-[10px] uppercase font-black tracking-widest text-slate-400 border-b border-slate-100">
                      <th className="px-6 py-4">Lead Ismi</th>
                      <th className="px-6 py-4">Yoshi</th>
                      <th className="px-6 py-4">Kontakt</th>
                      <th className="px-6 py-4">Yo'nalish</th>
                      <th className="px-6 py-4">Kelgan vaqti</th>
                      <th className="px-6 py-4 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => setShowOperatorSelect(true)}>
                        <div className="flex items-center gap-2">
                          Mas'ul Operator
                          <Filter className={`w-3 h-3 ${operatorFilter ? 'text-indigo-600' : 'text-slate-300'}`} />
                        </div>
                      </th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Izoh</th>
                      <th className="px-6 py-4 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredLeads.map(lead => (
                      <tr key={lead.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                              {lead.fullName?.[0] || 'L'}
                            </div>
                            <div>
                               <p className="font-bold text-sm text-slate-700">{lead.fullName}</p>
                               <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${
                                    lead.platform === 'facebook' || lead.platform === 'facebook_form' ? 'bg-blue-100 text-blue-600' :
                                    lead.platform === 'telegram' ? 'bg-sky-100 text-sky-600' :
                                    'bg-slate-100 text-slate-500'
                                  }`}>
                                    {lead.platform === 'facebook' || lead.platform === 'facebook_form' ? <Facebook className="w-2 h-2" /> : 
                                     lead.platform === 'telegram' ? 'TG' : 
                                     lead.platform === 'manual' ? 'MANU' : 'WEB'}
                                  </span>
                                  <p className="text-[10px] text-slate-400 truncate max-w-[100px] font-medium italic">{(lead.source || "Manual").replace('Telegram Bot ', '').replace('FB Ads: ', '')}</p>
                               </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                           <span className="text-xs text-slate-600">
                             {lead.age ? `${lead.age} yosh` : "---"}
                           </span>
                        </td>
                        <td className="px-6 py-5">
                          <div className="space-y-1 text-xs text-slate-600">
                            <a href={`tel:${lead.phone}`} className="flex items-center gap-2 hover:text-indigo-600 transition-colors group/tel">
                              <Phone className="w-3 h-3 opacity-40 text-indigo-500 group-hover/tel:opacity-100" /> 
                              <span className="font-bold">{lead.phone}</span>
                            </a>
                            <div className="text-[10px] text-slate-400 pl-5">{lead.address || "Manzil yo'q"}</div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                           <span className="text-xs font-medium text-slate-600 px-2 py-1 bg-slate-100 rounded-md">
                             {lead.direction || "Yo'nalishsiz"}
                           </span>
                        </td>
                        <td className="px-6 py-5">
                           <div className="text-xs font-bold text-slate-500">
                             {lead.createdAt?.toDate() ? formatUzbekDate(lead.createdAt.toDate()) : "---"}
                             <span className="block text-[10px] text-slate-400 font-medium">
                               {lead.createdAt?.toDate().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                             </span>
                           </div>
                        </td>
                        <td className="px-6 py-5">
                          {lead.operatorId ? (
                            <div className="flex items-center gap-2 text-xs font-black text-indigo-600 bg-indigo-50 px-3 py-2 rounded-xl border border-indigo-100 max-w-[150px] uppercase tracking-tighter shrink-0">
                               <UserCheck className="w-3.5 h-3.5" />
                               <span className="truncate">{lead.operatorName}</span>
                            </div>
                          ) : (
                            <button 
                              disabled={isUpdating === lead.id}
                              onClick={async () => {
                                if(!user) return;
                                await updateLeadInfo(lead.id, { 
                                  operatorId: user.uid, 
                                  operatorName: userProfile?.fullName || "Operator" 
                                });
                              }}
                              className="w-full bg-indigo-600 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 disabled:opacity-50"
                            >
                              {isUpdating === lead.id ? "Yuklanmoqda..." : "Qabul qilish"}
                            </button>
                          )}
                        </td>
                        <td className="px-6 py-5">
                          <select 
                            disabled={isUpdating === lead.id}
                            value={lead.status}
                            onChange={(e) => updateLeadStatus(lead.id, e.target.value as Lead["status"])}
                            className={`text-[10px] font-black uppercase rounded-xl px-4 py-2 bg-white border-2 border-slate-200 focus:ring-4 focus:ring-indigo-100 outline-none cursor-pointer transition-all shadow-sm disabled:opacity-50 ${statusLabels[lead.status].color}`}
                          >
                             {Object.entries(statusLabels).map(([val, info]) => (
                               <option key={val} value={val}>{info.label}</option>
                             ))}
                          </select>
                        </td>
                        <td className="px-6 py-5">
                           <button 
                             onClick={() => {
                               setShowCommentModal(lead);
                               setCommentText(lead.comment || "");
                             }}
                             className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${lead.comment ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
                             title={lead.comment || "Izoh qoldirish"}
                           >
                             <MessageCircle className="w-4 h-4" />
                           </button>
                        </td>
                        <td className="px-6 py-5 text-right relative">
                           <div className="relative inline-block">
                             <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(openMenuId === lead.id ? null : lead.id);
                                }}
                                className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 transition-all border border-transparent hover:border-slate-200"
                             >
                                <MoreVertical className="w-4 h-4" />
                             </button>
                             {openMenuId === lead.id && (
                               <div className="absolute right-0 top-10 bg-white border border-slate-100 shadow-2xl rounded-2xl p-2 z-[60] min-w-[140px] transition-all animate-in fade-in slide-in-from-top-2">
                                 <button 
                                   onClick={() => { setEditingLead(lead); setOpenMenuId(null); }}
                                   className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded-xl transition-all flex items-center gap-2"
                                 >
                                   <Users className="w-3.5 h-3.5" />
                                   Tahrirlash
                                 </button>
                                 {isAdminEmail && (
                                   <button 
                                     onClick={() => { setLeadToDelete(lead.id); setOpenMenuId(null); }}
                                     className="w-full text-left px-4 py-2.5 text-xs font-bold text-red-500 hover:bg-red-50 rounded-xl transition-all flex items-center gap-2"
                                   >
                                     <Trash2 className="w-3.5 h-3.5" />
                                     O'chirish
                                   </button>
                                 )}
                               </div>
                             )}
                           </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Edit/Add Lead Modal */}
              <AnimatePresence>
                {(showAddLead || editingLead) && (
                  <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <motion.div 
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.9, opacity: 0 }}
                      className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-md p-10"
                    >
                      <h2 className="text-2xl font-black mb-8">{editingLead ? "Leadni Tahrirlash" : "Yangi Lead Qo'shish"}</h2>
                      <div className="space-y-4">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Ism Sharif</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="Ism..."
                            value={editingLead ? editingLead.fullName : newLead.fullName}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, fullName: e.target.value});
                              else setNewLead({...newLead, fullName: e.target.value});
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Telefon</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="+998..."
                            value={editingLead ? editingLead.phone : newLead.phone}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, phone: e.target.value});
                              else setNewLead({...newLead, phone: e.target.value});
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Manzil</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="Manzil..."
                            value={editingLead ? (editingLead.address || "") : newLead.address}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, address: e.target.value});
                              else setNewLead({...newLead, address: e.target.value});
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Yo'nalish</label>
                          <select
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none appearance-none"
                            value={editingLead ? (editingLead.direction || "") : newLead.direction}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, direction: e.target.value});
                              else setNewLead({...newLead, direction: e.target.value});
                            }}
                          >
                            <option value="">Tanlang...</option>
                            <option value="Hamshiralik">Hamshiralik</option>
                            <option value="Feldsherlik">Feldsherlik</option>
                            <option value="Stomatologiya">Stomatologiya</option>
                            <option value="Farmaseftika">Farmaseftika</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Qayerdan (Manba)</label>
                          <select
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none appearance-none"
                            value={editingLead ? (editingLead.source || "") : newLead.source}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, source: e.target.value});
                              else setNewLead({...newLead, source: e.target.value});
                            }}
                          >
                            <option value="Manual">Tanlang...</option>
                            <option value="Telegram dm">Telegram dm</option>
                            <option value="Instagram dm">Instagram dm</option>
                            <option value="Filyer">Filyer</option>
                            <option value="Banner">Banner</option>
                            <option value="Tanish bilish">Tanish bilish</option>
                            <option value="Maktablar">Maktablar</option>
                            <option value="Facebook ads (ig)">Facebook ads (ig)</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Yoshi</label>
                          <input 
                            type="number"
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            value={editingLead ? (editingLead.age || "") : newLead.age}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, age: e.target.value});
                              else setNewLead({...newLead, age: e.target.value});
                            }}
                          />
                        </div>
                      </div>
                      <div className="flex gap-4 mt-10">
                        <button onClick={() => { setShowAddLead(false); setEditingLead(null); }} className="flex-1 py-4 text-sm font-bold text-slate-400 hover:bg-slate-50 rounded-2xl transition-all font-black uppercase tracking-widest">Bekor qilish</button>
                        <button 
                          disabled={isUpdating === (editingLead?.id || 'new')}
                          onClick={async () => {
                            if(editingLead) {
                              await updateLeadInfo(editingLead.id, editingLead);
                              setEditingLead(null);
                            } else {
                              if(!newLead.fullName) return;
                              setIsUpdating('new');
                              try {
                                const op = processedOperators.find(o => o.id === newLead.operatorId);
                                const response = await fetch('/api/leads', {
                                   method: 'POST',
                                   headers: {'Content-Type': 'application/json'},
                                   body: JSON.stringify({...newLead, operatorName: op?.name || "Tayinlanmagan"})
                                });
                                if (!response.ok) throw new Error("Lead qo'shib bo'lmadi");
                                setShowAddLead(false);
                                setNewLead({ fullName: "", phone: "", address: "", dob: "", direction: "", operatorId: "" });
                              } catch (err: any) {
                                alert(err.message);
                              } finally {
                                setIsUpdating(null);
                              }
                            }
                          }}
                          className="flex-1 py-4 bg-slate-900 text-white text-[10px] font-black uppercase tracking-[0.2em] rounded-2xl hover:bg-black transition-all shadow-xl shadow-slate-900/10 active:scale-95 disabled:opacity-50"
                        >
                          {isUpdating === (editingLead?.id || 'new') ? "Saqlanmoqda..." : "Saqlash"}
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {activeView === 'staff' && (
            <motion.div 
               key="staff"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="p-8 h-full overflow-y-auto"
            >
              <header className="mb-10 flex items-center justify-between">
                <div>
                  <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Jamoa Ro'yxati</h1>
                  <p className="text-slate-500 mt-1">CRM tizimidagi barcha faol operatorlar va mutaxassislar.</p>
                </div>
                {isAdminEmail && (
                  <button 
                    onClick={() => setShowAddStaff(true)}
                    className="bg-indigo-600 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-95"
                  >
                    <UserPlus className="w-4 h-4" />
                    Xodim qo'shish
                  </button>
                )}
              </header>

              <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
                <table className="w-full text-left">
                   <thead>
                    <tr className="bg-slate-50/50 text-[10px] uppercase font-black tracking-widest text-slate-400 border-b border-slate-100">
                       <th className="px-8 py-5">Xodim</th>
                       <th className="px-8 py-5">Kontakt</th>
                        <th className="px-8 py-5">Lavozim</th>
                       <th className="px-8 py-5">Yoshi</th>
                       <th className="px-8 py-5">Manzil</th>
                    </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-50 text-sm">
                    {processedOperators.map(op => (
                      <tr key={op.id} className="hover:bg-slate-50/30 transition-all">
                        <td className="px-8 py-5">
                          <div className="flex items-center gap-4">
                             <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-500 font-black">
                                {op.name[0]}
                             </div>
                             <p className="font-bold text-slate-800">{op.name}</p>
                          </div>
                        </td>
                        <td className="px-8 py-5">
                            <a href={`tel:${op.phone}`} className="text-xs font-bold text-slate-600 hover:text-indigo-600 transition-colors flex items-center gap-2">
                              <Phone className="w-3 h-3 opacity-40" />
                              {op.phone || "---"}
                            </a>
                        </td>
                        <td className="px-8 py-5">
                           <span className="px-3 py-1 bg-slate-100 rounded-lg text-[9px] font-black uppercase text-slate-500 tracking-tighter">
                             {op.role || "Operator"}
                           </span>
                        </td>
                        <td className="px-8 py-5 font-medium text-slate-600">{op.age ? `${op.age} yosh` : "---"}</td>
                        <td className="px-8 py-5 text-slate-500 italic max-w-[200px] truncate">{op.address || "---"}</td>
                      </tr>
                    ))}
                   </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

function NavItem({ active, onClick, icon, label, badge }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl transition-all relative group ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'text-slate-400 hover:bg-slate-800/50'}`}
    >
      <div className={active ? 'text-white' : 'group-hover:text-slate-200 transition-colors'}>{icon}</div>
      <span className="hidden lg:block text-sm font-bold tracking-wide">{label}</span>
      {badge !== undefined && (
        <span className={`absolute right-4 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${active ? 'bg-white text-indigo-600' : 'bg-slate-800 text-slate-400'}`}>
          {badge}
        </span>
      )}
      {active && <div className="absolute left-0 w-1 h-6 bg-indigo-300 rounded-r-full"></div>}
    </button>
  );
}

function StatsCard({ title, value, color, icon, trend }: { title: string; value: number | string; color: string; icon?: React.ReactNode; trend?: string }) {
  return (
    <div className="bg-white p-6 rounded-[2rem] shadow-sm border border-slate-200 overflow-hidden relative group hover:shadow-lg transition-all hover:-translate-y-1">
      <div className="flex items-center justify-between mb-4">
        <div className={`p-3 rounded-2xl ${color} shadow-lg shadow-indigo-200/20`}>
           {icon || <Users className="w-5 h-5 text-white" />}
        </div>
        {trend && (
          <span className="text-[10px] font-black text-emerald-500 bg-emerald-50 px-2 py-1 rounded-lg uppercase tracking-tighter">
            {trend}
          </span>
        )}
      </div>
      <div>
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{title}</p>
        <p className="text-3xl font-black text-slate-900 tracking-tight">{value}</p>
      </div>
    </div>
  );
}

