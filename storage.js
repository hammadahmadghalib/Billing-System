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

// ---------- database ----------
const DB = {
  key: "dukaan_bill_v2_guest",
  data: null,

  setUser(uid) { this.key = "dukaan_bill_v2_" + uid; },

  blank() {
    // dirty = settings/items badli hain aur cloud par bhejni hain
    // deletedBills = jo bills delete hue aur cloud se bhi hatane hain
    return { settings: null, items: [], bills: [], payments: [], billCounter: 0, dirty: false, rev: 0, deletedBills: [] };
  },

  load() {
    try { this.data = JSON.parse(localStorage.getItem(this.key)); } catch (e) { this.data = null; }
    if (!this.data) this.data = this.blank();
    this.data = Object.assign(this.blank(), this.data);
    return this.data;
  },

  // save({noDirty:true}) = sync ke baad, cloud ko dobara bhejne ki zaroorat nahi
  save(opts) {
    if (!(opts && opts.noDirty)) {
      this.data.dirty = true;
      this.data.rev = (this.data.rev || 0) + 1;
    }
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch (e) {
      alert("Data save nahi ho saka (storage full ho sakta hai). Backup download kar lein.");
    }
    if (!(opts && opts.noDirty) && typeof Cloud !== "undefined" && Cloud.user) Cloud.schedule();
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
