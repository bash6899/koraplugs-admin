import { initializeApp } from "https://gstatic.com";
import { 
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, addDoc, getDocs, query, where 
} from "https://gstatic.com";

const firebaseConfig = {
  apiKey: "AIzaSyBk9Hc6U6x0Sfm-bPiZOjvr7adCB1NOW5g",
  authDomain: "https://firebaseapp.com",
  projectId: "koraplugs-2024",
  storageBucket: "koraplugs-2024.firebasestorage.app",
  messagingSenderId: "647707001879",
  appId: "1:647707001879:web:c8965c51909e60f1684852",
  measurementId: "G-TYV4NJ26DT"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const DEFAULT_CONFIG = {
  platformName: "KoraPlugs",
  dailyRoiPercent: 10,
  minDeposit: 10,
  minWithdraw: 50,
  referralBonusPercent: 5,
  adminPassword: "admin123",
  wallets: {
    TRC20: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
    BEP20: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    ERC20: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    POLYGON: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F"
  }
};

export function formatFullDate() {
  return new Date().toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

export async function getCloudConfig() {
  const ref = doc(db, "settings", "platform");
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }
  return snap.data();
}

export async function saveCloudConfig(newCfg) {
  await setDoc(doc(db, "settings", "platform"), newCfg);
}

export async function registerCloudUser(fullName, email, password, refCode = "") {
  const cleanEmail = email.trim().toLowerCase();
  const userRef = doc(db, "users", cleanEmail);
  const snap = await getDoc(userRef);

  if (snap.exists()) {
    return { success: false, message: "This email address is already registered. Please Sign In." };
  }

  const newUser = {
    id: "KP" + Date.now().toString().slice(-6),
    fullName: fullName.trim(),
    email: cleanEmail,
    password: password.trim(),
    profitBalance: 0,
    referralCode: "KP" + Math.floor(1000 + Math.random() * 9000),
    referredBy: refCode.trim(),
    investments: [],
    createdAt: new Date().toISOString()
  };

  await setDoc(userRef, newUser);
  localStorage.setItem("kp_user_email", cleanEmail);
  return { success: true, user: newUser };
}

export async function loginCloudUser(email, password) {
  const cleanEmail = email.trim().toLowerCase();
  const snap = await getDoc(doc(db, "users", cleanEmail));

  if (!snap.exists() || snap.data().password !== password.trim()) {
    return { success: false, message: "Invalid email address or password." };
  }

  localStorage.setItem("kp_user_email", cleanEmail);
  return { success: true, user: snap.data() };
}

export async function getActiveCloudUser() {
  const email = localStorage.getItem("kp_user_email");
  if (!email) return null;
  const snap = await getDoc(doc(db, "users", email));
  return snap.exists() ? snap.data() : null;
}

export async function updateCloudUser(user) {
  await setDoc(doc(db, "users", user.email), user);
}

export function logoutCloudUser() {
  localStorage.removeItem("kp_user_email");
  window.location.replace("index.html");
}

export async function processCloud24HourProfits(user) {
  if (!user || !user.investments) return user;
  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  let updated = false;

  user.investments.forEach(inv => {
    if (inv.status === "active") {
      while (now >= inv.nextPayoutTime) {
        const profit = (inv.amount * inv.roiPercent) / 100;
        user.profitBalance = parseFloat((user.profitBalance + profit).toFixed(2));
        inv.totalEarned = parseFloat((inv.totalEarned + profit).toFixed(2));
        inv.nextPayoutTime += DAY_MS;
        updated = true;
      }
    }
  });

  if (updated) {
    await updateCloudUser(user);
  }
  return user;
}

export async function submitCloudDeposit(user, amount, network, txHash, proofBase64) {
  const cfg = await getCloudConfig();
  const amt = parseFloat(amount);
  if (amt < cfg.minDeposit) {
    return { success: false, message: `Minimum deposit amount is $${cfg.minDeposit.toFixed(2)}.` };
  }

  await addDoc(collection(db, "transactions"), {
    userEmail: user.email,
    userName: user.fullName,
    type: "deposit",
    amount: amt,
    network,
    txHash,
    proofImage: proofBase64,
    status: "pending",
    date: formatFullDate(),
    timestamp: Date.now()
  });
  return { success: true };
}

export async function submitCloudWithdraw(user, amount, network, walletAddress) {
  const cfg = await getCloudConfig();
  const amt = parseFloat(amount);
  if (amt < cfg.minWithdraw) {
    return { success: false, message: `Minimum withdrawal amount is $${cfg.minWithdraw.toFixed(2)}.` };
  }
  if (amt > user.profitBalance) {
    return { success: false, message: "Insufficient profit balance." };
  }

  user.profitBalance = parseFloat((user.profitBalance - amt).toFixed(2));
  await updateCloudUser(user);

  await addDoc(collection(db, "transactions"), {
    userEmail: user.email,
    userName: user.fullName,
    type: "withdraw",
    amount: amt,
    network,
    walletAddress,
    status: "pending",
    date: formatFullDate(),
    timestamp: Date.now()
  });
  return { success: true };
}

export async function getUserCloudTransactions(email) {
  const q = query(collection(db, "transactions"), where("userEmail", "==", email));
  const snap = await getDocs(q);
  const list = [];
  snap.forEach(d => list.push({ id: d.id, ...d.data() }));
  return list.sort((a, b) => b.timestamp - a.timestamp);
}

export async function getAllCloudTransactions() {
  const snap = await getDocs(collection(db, "transactions"));
  const list = [];
  snap.forEach(d => list.push({ id: d.id, ...d.data() }));
  return list.sort((a, b) => b.timestamp - a.timestamp);
}

export async function adminAcceptTransaction(tx) {
  await updateDoc(doc(db, "transactions", tx.id), {
    status: "accepted",
    actionDate: formatFullDate()
  });

  if (tx.type === "deposit") {
    const cfg = await getCloudConfig();
    const userRef = doc(db, "users", tx.userEmail);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const user = snap.data();
      user.investments.push({
        id: "INV" + Date.now().toString().slice(-5),
        amount: tx.amount,
        roiPercent: cfg.dailyRoiPercent,
        startTime: Date.now(),
        nextPayoutTime: Date.now() + (24 * 60 * 60 * 1000),
        totalEarned: 0,
        status: "active"
      });
      await setDoc(userRef, user);

      if (user.referredBy) {
        const q = query(collection(db, "users"), where("referralCode", "==", user.referredBy));
        const refSnap = await getDocs(q);
        refSnap.forEach(async (rDoc) => {
          const rUser = rDoc.data();
          const bonus = (tx.amount * cfg.referralBonusPercent) / 100;
          rUser.profitBalance = parseFloat((rUser.profitBalance + bonus).toFixed(2));
          await setDoc(doc(db, "users", rUser.email), rUser);
        });
      }
    }
  }
}

export async function adminDeclineTransaction(tx) {
  await updateDoc(doc(db, "transactions", tx.id), {
    status: "declined",
    actionDate: formatFullDate()
  });

  if (tx.type === "withdraw") {
    const userRef = doc(db, "users", tx.userEmail);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const user = snap.data();
      user.profitBalance = parseFloat((user.profitBalance + tx.amount).toFixed(2));
      await setDoc(userRef, user);
    }
  }
}
