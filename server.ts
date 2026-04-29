import express from "express";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import fs from "fs";
import path from "path";
import TelegramBot from "node-telegram-bot-api";
import { initializeApp } from "firebase/app";
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc,
  serverTimestamp, 
  increment, 
  getDoc, 
  getDocs, 
  query, 
  limit, 
  where 
} from "firebase/firestore";
import axios from "axios";
import admin from "firebase-admin";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

// Constants
const PORT = 3000;
const token = process.env.TELEGRAM_BOT_TOKEN || "8737636600:AAG5_689dTtF_E8-3BM-YLV2j43O2Ztxi4U";
const igToken = process.env.INSTAGRAM_PAGE_ACCESS_TOKEN;
const igVerifyToken = process.env.INSTAGRAM_VERIFY_TOKEN;

async function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Health check for Cloud Run
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Load Firebase Config safely inside startServer
  let firebaseConfig: any;
  try {
    if (process.env.FIREBASE_CONFIG) {
      firebaseConfig = JSON.parse(process.env.FIREBASE_CONFIG);
    } else {
      const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
      console.log(`Loading config from: ${configPath}`);
      firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
    }
  } catch (err: any) {
    console.error("FAILED TO LOAD FIREBASE CONFIG:", err.message);
    throw new Error(`Firebase configuration error: ${err.message}`);
  }

  // Firebase Client SDK initialization
  const firebaseApp = initializeApp(firebaseConfig);
  const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

  // Admin SDK initialization (keep for Auth if needed)
  if (!admin.apps.length) {
    console.log(`[INIT] Initializing Admin SDK for Auth...`);
    admin.initializeApp({
      projectId: firebaseConfig.projectId
    });
  }
  const adminApp = admin.apps[0];
  const adminAuth = getAdminAuth(adminApp);

  console.log(`[INIT] Firebase initialized. Project: ${firebaseConfig.projectId}, Database: ${firebaseConfig.firestoreDatabaseId}`);

  // Test connection
  (async () => {
    try {
      const snap = await getDocs(query(collection(db, "leads"), limit(1)));
      console.log(`[DEBUG] Client SDK connection test successful. Found ${snap.size} leads.`);
    } catch (err: any) {
      console.error("[DEBUG] Client SDK connection test FAILED:", err.message);
    }
  })();

  // Endpoint to create a user (Admin only in real app)
  app.post("/api/users", async (req, res) => {
    const { email, password, fullName, phone, age, address, role } = req.body;
    try {
      const userRecord = await adminAuth.createUser({
        email,
        password,
        displayName: fullName,
      });

      // Save to users collection using Client SDK
      await setDoc(doc(db, "users", userRecord.uid), {
        fullName,
        phone,
        age,
        address,
        role,
        isComplete: true
      });

      // Also add as operator
      if (role === 'operator' || role === 'manager') {
        await setDoc(doc(db, "operators", userRecord.uid), {
          name: fullName,
          phone,
          age,
          address,
          role,
          activeLeads: 0,
          wonLeads: 0
        });
      }

      res.status(201).json({ success: true, uid: userRecord.uid });
    } catch (err: any) {
      console.error("User Creation Error:", err);
      res.status(500).json({ error: err.message });
    }
  });

  let bot: TelegramBot | null = null;

  const getBot = (startPolling = true) => {
    if (!token) return null;
    if (!bot) {
      bot = new TelegramBot(token, { polling: startPolling });
      bot.on("polling_error", (err: any) => {
        if (err.message && err.message.includes("409 Conflict")) {
          // Log but don't crash or spam; this is expected during Cloud Run deployments
          console.warn("Telegram: 409 Conflict (multiple instances). Polling might be restricted.");
        } else {
          console.error("Telegram Polling Error:", err.message || err);
        }
      });
    }
    return bot;
  };

  // Bot Status check
  app.get("/api/bot-status", async (req, res) => {
    const activeBot = getBot(true);
    if (!activeBot) return res.status(404).json({ error: "Telegram tokeni topilmadi" });
    try {
      const me = await activeBot.getMe();
      res.json({
        username: me.username,
        firstName: me.first_name,
        webhook: "Polling rejimi faol",
        instagram: !!igToken ? "Sozlangan" : "Sozlanmagan"
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- FACEBOOK/INSTAGRAM WEBHOOK DATA (POST) ---
  app.post("/api/instagram-webhook", async (req, res) => {
    const body = req.body;

    // Instagram Messages - DISABLED by user request
    if (body.object === "instagram") {
      return res.status(200).send("DISABLED");
    }

    // 2. Facebook Page Lead Gen Forms
    if (body.object === "page") {
      for (const entry of body.entry) {
        if (entry.changes) {
          for (const change of entry.changes) {
            if (change.field === "leadgen") {
              const leadId = change.value.leadgen_id;
              console.log(`New Lead Received: ${leadId}`);
              
              try {
                await addDoc(collection(db, "leads"), {
                  fullName: "Yangi Lead (Formadan)",
                  phone: "Noma'lum",
                  address: "Forma orqali",
                  age: "Noma'lum",
                  status: "new", // Always new by default
                  platform: "facebook_form",
                  source: `Lead ID: ${leadId}`,
                  operatorId: null,
                  operatorName: "Tayinlanmagan",
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                console.error("LeadGen Save Error:", err);
              }
            }
          }
        }
      }
      return res.status(200).send("EVENT_RECEIVED");
    }

    res.sendStatus(404);
  });

  // Webhook Verification (GET)
app.get(["/api/webhook/facebook", "/api/instagram-webhook"], (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  // Use the environment variable or a default safe one for the user
  const VERIFY_TOKEN = process.env.FACEBOOK_VERIFY_TOKEN || "my_secure_verify_token_123";

  if (mode && token) {
    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      console.log("WEBHOOK_VERIFIED");
      return res.status(200).send(challenge);
    } else {
      console.warn("WEBHOOK_VERIFICATION_FAILED: Token mismatch");
      return res.sendStatus(403);
    }
  }
  res.sendStatus(404);
});

// Webhook logs for debugging
let webhookLogs: any[] = [];

// CRM: Create Manual/Webhook Lead
app.post(["/api/leads", "/api/webhook/facebook"], async (req, res) => {
    const logEntry = {
      timestamp: new Date().toISOString(),
      body: req.body,
      headers: req.headers,
      method: req.method
    };
    webhookLogs.unshift(logEntry);
    if (webhookLogs.length > 20) webhookLogs.pop();

    console.log("--- WEBHOOK RECEIVED ---");

    // Robust mapping for different platforms (Ads, Zapier, Make)
    const findField = (queries: string[]) => {
      // Search in body keys
      for (const key of Object.keys(req.body)) {
        const lowerKey = key.toLowerCase();
        // Exact match or contains
        if (queries.some(q => lowerKey === q.toLowerCase() || lowerKey.includes(q.toLowerCase()))) {
          return req.body[key];
        }
      }
      return null;
    };

    const name = req.body.fullName || req.body.name || findField(['full name', 'first_name', 'ism', 'f.i.sh', 'client name', 'fullname']) || "Yangi Lead";
    const userPhone = req.body.phone || req.body.phone_number || findField(['phone', 'tel', 'telefon', 'nomer', 'number', 'mobile', 'telephone']) || "Noma'lum";
    const userAddress = req.body.address || req.body.city || findField(['address', 'location', 'manzil', 'shahar', 'city', 'tuman', 'viloyat']) || "Noma'lum";
    const userDirection = req.body.direction || req.body.course || findField(['direction', 'course', 'yo\'nalish', 'yonalish', 'yunalish', 'interested', 'yonalish']) || "Yo'nalishsiz";

    try {
      const docRef = await addDoc(collection(db, "leads"), {
        fullName: String(name),
        phone: String(userPhone),
        address: String(userAddress),
        age: req.body.age || "Noma'lum",
        direction: String(userDirection),
        status: "new",
        platform: req.body.platform || "webhook",
        source: req.body.source || (req.body.ad_name ? req.body.ad_name : "Tashqi manba"),
        operatorId: req.body.operatorId || null,
        operatorName: req.body.operatorName || "Tayinlanmagan",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      res.status(201).json({ id: docRef.id, success: true });
    } catch (err: any) {
      console.error("❌ Lead Creation Error:", err);
      res.status(500).json({ error: err.message });
    }
});

app.get("/api/webhook-logs", (req, res) => {
  res.json(webhookLogs);
});

  // CRM: Delete Lead
  app.delete("/api/leads/:id", async (req, res) => {
    const { id } = req.params;
    console.log(`[DELETE /api/leads/${id}] Deleting lead...`);
    try {
      const leadRef = doc(db, "leads", id);
      const leadSnap = await getDoc(leadRef);
      if (!leadSnap.exists()) {
        console.warn(`[DELETE /api/leads/${id}] Lead not found`);
        return res.status(404).json({ error: "Lead topilmadi" });
      }
      
      const leadData = leadSnap.data() || {};
      
      // Update operator stats
      if (leadData.operatorId) {
         console.log(`[DELETE /api/leads/${id}] decrementing activeLeads for ${leadData.operatorId}`);
         const opRef = doc(db, "operators", leadData.operatorId);
         const opSnap = await getDoc(opRef);
         if (opSnap.exists()) {
           await updateDoc(opRef, { activeLeads: increment(-1) });
         }
      }

      const logPath = path.resolve(process.cwd(), "deletion_logs.txt");
      await fs.promises.appendFile(logPath, `Deleted lead: ${id} at ${new Date().toISOString()}\n`);
      
      await deleteDoc(leadRef);
      console.log(`[DELETE /api/leads/${id}] Success`);
      res.json({ success: true });
    } catch (err: any) {
      console.error(`[DELETE /api/leads/${id}] ERROR:`, err);
      res.status(500).json({ error: err.message, stack: err.stack, code: err.code });
    }
  });

  // CRM: List Operators
  app.get("/api/operators", async (req, res) => {
    try {
      const snapshot = await getDocs(collection(db, "operators"));
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      res.json(list);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });  // CRM: Update Lead Status & Assignment
  app.patch("/api/leads/:id", async (req, res) => {
    const { id } = req.params;
    const { status, operatorId, operatorName, fullName, phone, address, age, direction, comment, source } = req.body;
    console.log(`[PATCH /api/leads/${id}] Attempting update. Status: ${status}, OpName: ${operatorName}`);
    try {
      const leadRef = doc(db, "leads", id);
      const leadSnap = await getDoc(leadRef);
      if (!leadSnap.exists()) {
        console.warn(`[PATCH /api/leads/${id}] Lead not found`);
        return res.status(404).json({ error: "Lead topilmadi" });
      }
      
      const oldData = leadSnap.data() || {};
      const updateData: any = {
        updatedAt: serverTimestamp()
      };
      
      if (status) updateData.status = status;
      if (operatorId) updateData.operatorId = operatorId;
      if (operatorName) updateData.operatorName = operatorName;
      if (fullName) updateData.fullName = fullName;
      if (phone) updateData.phone = phone;
      if (address) updateData.address = address;
      if (age) updateData.age = age;
      if (direction) updateData.direction = direction;
      if (comment !== undefined) updateData.comment = comment;
      if (source) updateData.source = source;

      console.log(`[PATCH /api/leads/${id}] Updating Firestore...`);
      await updateDoc(leadRef, updateData);
      console.log(`[PATCH /api/leads/${id}] Firestore update successful`);

      // Update Operator Stats
      if (operatorId && oldData.operatorId !== operatorId) {
         console.log(`[PATCH /api/leads/${id}] Assignment changed from ${oldData.operatorId} to ${operatorId}`);
         const opRef = doc(db, "operators", operatorId);
         const opSnap = await getDoc(opRef);
         if (opSnap.exists()) {
           await updateDoc(opRef, { activeLeads: increment(1) });
         }
         
         if (oldData.operatorId) {
           const oldOpRef = doc(db, "operators", oldData.operatorId);
           const oldOpSnap = await getDoc(oldOpRef);
           if (oldOpSnap.exists()) {
             await updateDoc(oldOpRef, { activeLeads: increment(-1) });
           }
         }
      }

      if (status === "won" && oldData.status !== "won") {
        const opId = operatorId || oldData.operatorId;
        if (opId) {
          const opRef = doc(db, "operators", opId);
          const opSnap = await getDoc(opRef);
          if (opSnap.exists()) {
            await updateDoc(opRef, { wonLeads: increment(1) });
          }
        }
      }

      res.json({ success: true });
    } catch (err: any) {
      console.error(`[PATCH /api/leads/${id}] Error:`, err);
      res.status(500).json({ error: err.message, stack: err.stack, code: err.code });
    }
  });

  // CRM: Mark Chat as Read
  app.post("/api/chats/:id/read", async (req, res) => {
    const { id } = req.params;
    try {
      const chatRef = doc(db, "chats", id);
      await updateDoc(chatRef, { unreadCount: 0 });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/send-message", async (req, res) => {
    const { chatId, text, platform } = req.body;
    if (!chatId || !text) return res.status(400).json({ error: "ChatId yoki matn yetishmayapti" });

    try {
      if (platform === "telegram") {
        const activeBot = getBot(true);
        if (!activeBot) throw new Error("Telegram tokeni sozlanmagan");
        await activeBot.sendMessage(chatId, text);
      } else {
        throw new Error("Instagram DM vaqtincha to'xtatilgan");
      }

      const messagesRef = collection(db, "chats", chatId, "messages");
      await addDoc(messagesRef, {
        text,
        sender: "admin",
        platform: platform || "telegram",
        chatId,
        timestamp: serverTimestamp(),
      });
      
      const chatRef = doc(db, "chats", chatId);
      await updateDoc(chatRef, {
        lastMessage: text,
        updatedAt: serverTimestamp(),
        unreadCount: 0, // Reset when admin replies
      });
      
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Telegram Bot Logic
  const setupBot = async () => {
    const activeBot = getBot(true);
    if (!activeBot) return;

    try {
      activeBot.on("message", async (msg) => {
        try {
          const chatId = msg.chat.id.toString();
          const stateRef = doc(db, "bot_states", chatId);
          const stateSnap = await getDoc(stateRef);
          const state = stateSnap.exists() ? stateSnap.data() || { step: "idle" } : { step: "idle" };

          // Handle shared contact (Phone number)
          if (msg.contact && state.step === "awaiting_phone") {
            const phoneNumber = msg.contact.phone_number;
            const newData = { ...state.data, phone: phoneNumber };
            await updateDoc(stateRef, { step: "awaiting_location", data: newData });
            activeBot.sendMessage(chatId, "Rahmat! Endi manzilni yozing (Masalan: Shahrisabz shahar, Kitob tumani...):", {
              reply_markup: { remove_keyboard: true }
            });
            return;
          }

          if (!msg.text) return;
          const text = msg.text;

          // Handle /start command
          if (text === "/start") {
            await setDoc(stateRef, { step: "awaiting_name", data: {} });
            activeBot.sendMessage(chatId, "Assalomu alaykum! Shahrisabz xalqaro tibbiyot texnikumining rasmiy botiga xush kelibsiz! ✨\n\nRo'yxatdan o'tish uchun ism familiyangizni kiriting:");
            return;
          }

          // --- Flow Logic ---
          if (state.step === "awaiting_name") {
            const newData = { ...state.data, fullName: text };
            await updateDoc(stateRef, { step: "awaiting_phone", data: newData });
            activeBot.sendMessage(chatId, "Rahmat! Endi telefon raqamingizni kiriting yoki quyidagi tugma orqali yuboring:", {
              reply_markup: {
                keyboard: [[{ text: "📞 Raqamni yuborish", request_contact: true }]],
                one_time_keyboard: true,
                resize_keyboard: true
              }
            });
            return;
          }

          if (state.step === "awaiting_phone") {
            const newData = { ...state.data, phone: text };
            await updateDoc(stateRef, { step: "awaiting_location", data: newData });
            activeBot.sendMessage(chatId, "Qayerdansiz? (Masalan: Shahrisabz shahar, Kitob tumani...)", {
               reply_markup: { remove_keyboard: true }
            });
            return;
          }

          if (state.step === "awaiting_location") {
            const newData = { ...state.data, address: text };
            await updateDoc(stateRef, { step: "awaiting_direction", data: newData });
            activeBot.sendMessage(chatId, "Qaysi yo'nalishni tanlaysiz?", {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "Hamshiralik", callback_data: "dir_Hamshiralik" }, { text: "Feldsherlik", callback_data: "dir_Feldsherlik" }],
                  [{ text: "Stomatologiya", callback_data: "dir_Stomatologiya" }, { text: "Farmaseftika", callback_data: "dir_Farmaseftika" }]
                ]
              }
            });
            return;
          }

          if (state.step === "awaiting_direction") {
            activeBot.sendMessage(chatId, "Iltimos, yuqoridagi tugmalardan birini tanlang yoki /start buyrug'ini bosing.");
            return;
          }

          if (state.step === "confirming") {
            activeBot.sendMessage(chatId, "Ma'lumotlaringizni tasdiqlang yoki qayta boshlash uchun /start buyrug'ini bosing.");
            return;
          }

          // If it's a random message during questionnaire and not handled above
          const chatRef = doc(db, "chats", chatId);
          if (state.step === "idle" || !state.step) {
            await setDoc(chatRef, {
              chatId,
              platform: "telegram",
              firstName: msg.from?.first_name || "Mijoz",
              lastName: msg.from?.last_name || "",
              username: msg.from?.username || "",
              lastMessage: msg.text,
              updatedAt: serverTimestamp(),
              unreadCount: increment(1),
            }, { merge: true });

            const messagesRef = collection(db, "chats", chatId, "messages");
            await addDoc(messagesRef, {
              text: msg.text,
              sender: "user",
              platform: "telegram",
              chatId,
              timestamp: serverTimestamp(),
            });
          }
        } catch (err: any) {
          console.error("Telegram onMessage Error:", err.message);
        }
      });

      // Handle Direction Selection and Confirmation
      activeBot.on("callback_query", async (query) => {
        try {
          const chatId = query.message?.chat.id.toString();
          if (!chatId || !query.data) return;

          // Immediate answer to stop the loading spinner in Telegram
          try { activeBot.answerCallbackQuery(query.id); } catch (e) {}

          const stateRef = doc(db, "bot_states", chatId);
          const stateSnap = await getDoc(stateRef);
          if (!stateSnap.exists()) return;
          const state = stateSnap.data() || {};

          if (query.data.startsWith("dir_")) {
            const direction = query.data.replace("dir_", "");
            const newData = { ...state.data, direction };
            await updateDoc(stateRef, { step: "confirming", data: newData });

            const summary = `Ma'lumotlaringiz:\n\n👤 Ism: ${newData.fullName}\n📍 Manzil: ${newData.address}\n📞 Tel: ${newData.phone}\n🎓 Yo'nalish: ${newData.direction}\n\nHammasi to'g'rimi?`;
            
            activeBot.sendMessage(chatId, summary, {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "✅ Yuborish", callback_data: "submit_lead" }],
                  [{ text: "❌ Qaytadan boshlash", callback_data: "restart_bot" }]
                ]
              }
            });
          }

          if (query.data === "restart_bot") {
            await setDoc(stateRef, { step: "awaiting_name", data: {} });
            activeBot.sendMessage(chatId, "Qayta boshlaymiz.\n\nIsm familiangiz nima?");
          }

          if (query.data === "submit_lead") {
            const leadData = state.data;
            
            // 1. Create Lead in Firestore
            await addDoc(collection(db, "leads"), {
              ...leadData,
              status: "new",
              platform: "telegram",
              source: `@${query.from.username || "noma'lum"}`,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            // 2. Add as a consolidated message in Chat
            const chatRef = doc(db, "chats", chatId);
            const summaryText = `✅ Yangi ariza qoldirildi:\n\n👤 Ism: ${leadData.fullName}\n📍 Manzil: ${leadData.address}\n📞 Tel: ${leadData.phone}\n🎓 Yo'nalish: ${leadData.direction}`;
            
            await setDoc(chatRef, {
              chatId,
              platform: "telegram",
              firstName: query.from.first_name || "Mijoz",
              lastName: query.from.last_name || "",
              username: query.from.username || "",
              lastMessage: summaryText,
              updatedAt: serverTimestamp(),
              unreadCount: increment(1),
            }, { merge: true });

            const messagesRef = collection(db, "chats", chatId, "messages");
            await addDoc(messagesRef, {
              text: summaryText,
              sender: "user",
              platform: "telegram",
              chatId,
              timestamp: serverTimestamp(),
            });

            // 3. Reset bot state to idle
            await setDoc(stateRef, { step: "idle", data: {} });

            activeBot.sendMessage(chatId, "Rahmat! Arizangiz qabul qilindi. Tez orada operatorlarimiz bog'lanishadi.");
            
            // Send the contract file
            const contractPath = path.resolve(process.cwd(), "Shxtt_Shartnoma.docx");
            if (fs.existsSync(contractPath)) {
              await activeBot.sendDocument(chatId, contractPath, {
                caption: "Sizning shartnomangiz. Iltimos yuklab oling."
              });
            } else {
              console.warn("Contract file not found at:", contractPath);
            }
          }
        } catch (err: any) {
          console.error("Telegram onCallbackQuery Error:", err.message);
        }
      });
    } catch (err) {
      console.error("Bot setup error:", err);
    }
  };

  // setupBot(); // Moved down after middleware

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`>>> CRM SERVER READY ON PORT ${PORT} <<<`);
    setupBot();
  });
}

startServer().catch(err => console.error("FATAL:", err));
