// ============================================================
// storage.js  -  data save/load (browser localStorage) + helpers
// Har account ka data alag key mein save hota hai.
// ============================================================

// ---------- chhote helpers ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const r2 = n => Math.round((+n || 0) * 100) / 100;
const sum = (arr, fn) => arr.reduce((a, x) => a + fn(x), 0);
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const fmtDate = iso => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const money = n => ((typeof DB !== "undefined" && DB.data && DB.data.settings && DB.data.settings.currency) || "Rs") + " " +
  Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });

// ---------- IndexedDB (bara data ke liye, localStorage sirf 5MB deta hai) ----------
const IDB = {
  db: null,
  opening: null,

  open() {
    if (this.opening) return this.opening;
    this.opening = new Promise(res => {
      try {
        const r = indexedDB.open("dukaan_bill", 1);
        r.onupgradeneeded = () => { r.result.createObjectStore("kv"); };
        r.onsuccess = () => { this.db = r.result; res(true); };
        r.onerror = r.onblocked = () => res(false);
      } catch (e) { res(false); }
    });
    return this.opening;
  },

  get(key) {
    return new Promise(res => {
      if (!this.db) return res(undefined);
      try {
        const q = this.db.transaction("kv").objectStore("kv").get(key);
        q.onsuccess = () => res(q.result);
        q.onerror = () => res(undefined);
      } catch (e) { res(undefined); }
    });
  },

  set(key, val) {
    return new Promise(res => {
      if (!this.db) return res(false);
      try {
        const t = this.db.transaction("kv", "readwrite");
        t.objectStore("kv").put(val, key);
        t.oncomplete = () => res(true);
        t.onerror = t.onabort = () => res(false);
      } catch (e) { res(false); }
    });
  }
};

// ---------- database ----------
// Data memory mein rehta hai (tez), aur thori der baad (200ms) IndexedDB mein mehfooz hota hai.
const DB = {
  key: "dukaan_bill_v2_guest",
  data: null,
  _timer: null,
  _writing: null,
  _again: false,
  _warned: false,

  setUser(uid) { this.key = "dukaan_bill_v2_" + uid; },

  blank() {
    // dirty = settings/items badli hain aur cloud par bhejni hain
    // deletedBills = jo bills delete hue aur cloud se bhi hatane hain
    return { settings: null, items: [], bills: [], payments: [], billCounter: 0, dirty: false, rev: 0, deletedBills: [] };
  },

  // IndexedDB se data lata hai. Purana localStorage data ho to usay IndexedDB mein muntaqil kar deta hai.
  async load() {
    clearTimeout(this._timer);
    const idbOk = await IDB.open();
    let d = idbOk ? await IDB.get(this.key) : undefined;
    if (!d) {
      let old = null;
      try { old = JSON.parse(localStorage.getItem(this.key)); } catch (e) { old = null; }
      if (old) {
        d = old;
        if (idbOk && await IDB.set(this.key, old)) { try { localStorage.removeItem(this.key); } catch (e) { /* ignore */ } }
      }
    }
    this.data = Object.assign(this.blank(), d || {});
    return this.data;
  },

  // save({noDirty:true}) = sync ke baad, cloud ko dobara bhejne ki zaroorat nahi
  save(opts) {
    if (!(opts && opts.noDirty)) {
      this.data.dirty = true;
      this.data.rev = (this.data.rev || 0) + 1;
    }
    this.persist();
    if (!(opts && opts.noDirty) && typeof Cloud !== "undefined" && Cloud.user) Cloud.schedule();
  },

  persist() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 200);
  },

  // Foran disk par likhna (logout, tab band hone se pehle). Ek waqt mein ek hi likhai chalti hai.
  async flush() {
    clearTimeout(this._timer);
    if (!this.data) return;
    if (this._writing) { this._again = true; return this._writing; }
    this._writing = (async () => {
      do {
        this._again = false;
        let ok = IDB.db ? await IDB.set(this.key, this.data) : false;
        if (!ok) {
          try { localStorage.setItem(this.key, JSON.stringify(this.data)); ok = true; } catch (e) { ok = false; }
        }
        if (!ok && !this._warned) {
          this._warned = true;
          alert("Data save nahi ho saka (jagah khatam ho sakti hai). Backup download kar lein.");
        }
      } while (this._again);
      this._writing = null;
    })();
    return this._writing;
  },

  uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  },

  exportBackup() {
    const blob = new Blob([JSON.stringify(this.data)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dukaan-backup-" + ymd(new Date()) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },

  importBackup(file, cb) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!d || !Array.isArray(d.items) || !Array.isArray(d.bills) || !d.settings) throw new Error("bad");
        this.data = Object.assign(this.blank(), d);
        this.data.bills.forEach(b => { b.synced = false; }); // cloud par dobara chale jayen
        this.save();
        cb(true);
      } catch (e) { cb(false); }
    };
    r.onerror = () => cb(false);
    r.readAsText(file);
  }
};

// Tab band ya chhupne se pehle baqi data likh do
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { if (DB.data) DB.flush(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && DB.data) DB.flush(); });
}
