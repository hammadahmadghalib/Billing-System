// ============================================================
// cloud.js  -  login, cloud backup (sync), subscription check
// ============================================================
"use strict";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const Cloud = {
  user: null,
  shop: null,        // cached shop row (profile ke baghair)
  shopFull: null,    // taaza shop row (profile ke saath), sirf memory mein
  noShop: false,
  syncing: false,
  timer: null,
  lastError: "",
  onAccessChange: null,

  // ---------- traffic control ----------
  // Server load kam rakhne ke liye: sync ke darmiyan kam az kam waqt, galti par barhta intezar (backoff),
  // admin ki taraf se sync ka waqfa aur maintenance mode.
  settings: { maintenance: false, message: "", sync_seconds: 60 },
  settingsAt: 0,
  failCount: 0,
  nextOk: 0,          // is waqt se pehle auto-sync nahi hoga (backoff)
  lastRun: 0,
  MIN_GAP: 5000,      // do sync ke darmiyan kam az kam 5 second
  FORCE_GAP: 3000,    // "Abhi sync karein" button ke liye 3 second
  BATCH: 25,          // ek baar mein itne bills
  BATCH_PAUSE: 1500,  // batches ke darmiyan 1.5 second

  jitter(ms) { return Math.round(ms * (0.8 + Math.random() * 0.4)); },
  interval() { return Math.min(600, Math.max(30, +this.settings.sync_seconds || 60)) * 1000; },

  loadSettingsCache() {
    try {
      const c = JSON.parse(localStorage.getItem("dukaan_app_settings"));
      if (c && typeof c === "object") this.settings = { ...this.settings, ...c };
    } catch (e) { /* ignore */ }
  },

  async fetchSettings(force) {
    const ttl = this.settings.maintenance ? 45e3 : 300e3;
    if (!force && Date.now() - this.settingsAt < ttl) return;
    this.settingsAt = Date.now();
    try {
      const { data, error } = await sb.rpc("get_app_settings");
      if (error || !data) return;
      const was = this.settings.maintenance;
      this.settings = {
        maintenance: !!data.maintenance, message: String(data.message || ""),
        sync_seconds: Math.min(600, Math.max(30, +data.sync_seconds || 60))
      };
      try { localStorage.setItem("dukaan_app_settings", JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
      if (typeof updateSyncBadge === "function") updateSyncBadge();
      if (was && !this.settings.maintenance) { this.nextOk = 0; this.schedule(1500); }
    } catch (e) { /* offline */ }
  },

  // Galti ke baad agla try kab: 30s, 1m, 2m, 4m, 8m, phir 10m (thori random farq ke saath)
  noteFailure(msg) {
    const m = String(msg || "").toLowerCase();
    if (m.includes("maintenance")) {
      this.settings.maintenance = true;
      this.nextOk = Date.now() + Math.max(this.interval(), 120e3);
      return;
    }
    this.failCount++;
    let wait = Math.min(600e3, 30e3 * Math.pow(2, this.failCount - 1));
    if (m.includes("rate limit")) wait = Math.max(wait, 90e3);
    this.nextOk = Date.now() + this.jitter(wait);
  },

  async changePassword(oldPw, newPw) {
    if (!this.user) return { error: { message: "Login zaroori hai" } };
    try {
      const chk = await sb.auth.signInWithPassword({ email: this.user.email, password: oldPw });
      if (chk.error) return { error: { message: "invalid login" } };
      const { error } = await sb.auth.updateUser({ password: newPw });
      return error ? { error } : {};
    } catch (e) { return { error: e }; }
  },

  loginPhone() {
    const e = (this.user && this.user.email) || "";
    return e.startsWith("p") && e.includes("@") ? e.slice(1, e.indexOf("@")) : e;
  },

  // ---------- phone <-> login ----------
  // Dukaandaar phone number se login karta hai. Supabase ko email chahiye,
  // is liye phone se ek andar ka email banta hai (koi email bheji nahi jati).
  alias(phone) { return "p" + String(phone).replace(/\D/g, "") + "@gmail.com"; },

  normPhone(p) {
    let d = String(p || "").replace(/\D/g, "");
    if (d.startsWith("0092")) d = d.slice(4);
    else if (d.startsWith("92") && d.length === 12) d = d.slice(2);
    if (d.length === 10 && d[0] === "3") d = "0" + d;
    return d;
  },
  validPhone(d) { return d.length >= 10 && d.length <= 13; },

  friendly(e) {
    const m = ((e && e.message) || "").toLowerCase();
    if (m.includes("invalid login")) return "Phone ya password galat hai";
    if (m.includes("already")) return "Yeh phone number pehle se registered hai. Login karein";
    if (m.includes("least")) return "Password kam az kam 6 harf ka rakhein";
    if (m.includes("rate limit") || m.includes("too many")) return "Thori der baad dobara koshish karein";
    if (m.includes("fetch") || m.includes("network")) return "Internet nahi hai, check karein";
    return (e && e.message) ? e.message : "Kuch masla aa gaya";
  },

  // ---------- session ----------
  async init() {
    try {
      const { data } = await sb.auth.getSession();
      if (data && data.session) { this.user = data.session.user; return this.user; }
    } catch (e) { /* offline ho sakta hai */ }
    // Offline fallback: pehle se login session browser mein save hai
    try {
      const ref = SUPABASE_URL.split("//")[1].split(".")[0];
      const raw = localStorage.getItem("sb-" + ref + "-auth-token");
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.user) { this.user = s.user; return this.user; }
      }
    } catch (e) { /* ignore */ }
    return null;
  },

  async signUp(o) {
    try {
      const { data, error } = await sb.auth.signUp({
        email: this.alias(o.phone),
        password: o.password,
        options: { data: { shop_name: o.shopName, owner_phone: o.phone, address: o.address, business_type: o.type } }
      });
      if (error) return { error };
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        return { error: { message: "User already registered" } };
      }
      this.user = data.user;
      return { user: data.user, session: data.session };
    } catch (e) { return { error: e }; }
  },

  async signIn(phone, password) {
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: this.alias(phone), password });
      if (error) return { error };
      this.user = data.user;
      return { user: data.user };
    } catch (e) { return { error: e }; }
  },

  async signOut() {
    try { await sb.auth.signOut(); } catch (e) { /* ignore */ }
    this.user = null; this.shop = null; this.shopFull = null;
  },

  // ---------- subscription ----------
  shopKey() { return "dukaan_shop_" + this.user.id; },
  loadCache() {
    try { this.shop = JSON.parse(localStorage.getItem(this.shopKey())) || null; } catch (e) { this.shop = null; }
  },
  persistShop() {
    try { localStorage.setItem(this.shopKey(), JSON.stringify(this.shop)); } catch (e) { /* ignore */ }
  },

  async refreshShop() {
    if (!this.user) return false;
    try {
      const { data, error } = await sb.from("shops").select("*").eq("id", this.user.id).maybeSingle();
      if (error) throw error;
      this.lastRefreshAt = Date.now();
      if (!data) { this.noShop = true; return true; }
      this.noShop = false;
      this.shopFull = data;
      const { profile, ...rest } = data;
      const prev = this.shop || {};
      this.shop = { ...rest, checkedAt: Date.now(), maxSeen: Math.max(Date.now(), prev.maxSeen || 0) };
      this.persistShop();
      return true;
    } catch (e) {
      this.lastError = (e && e.message) || String(e);
      return false;
    }
  },

  // Kya app chalane ki ijazat hai?
  access() {
    if (this.noShop) return { ok: false, reason: "noshop" };
    const s = this.shop;
    if (!s) return { ok: false, reason: "needs_online" };
    const now = Date.now();
    if (s.status === "blocked") return { ok: false, reason: "blocked" };
    const exp = Date.parse(s.expires_at);
    if (now >= exp) return { ok: false, reason: "expired" };
    // clock peeche karne ki koshish, ya bohat din se server check nahi hua
    if (now < (s.maxSeen || 0) - 36e5) return { ok: false, reason: "needs_online" };
    if (now - s.checkedAt > OFFLINE_GRACE_DAYS * 864e5) return { ok: false, reason: "needs_online" };
    if (now > (s.maxSeen || 0)) { s.maxSeen = now; this.persistShop(); }
    return { ok: true, days: Math.max(0, Math.ceil((exp - now) / 864e5)), expires: exp };
  },

  // ---------- naya phone par cloud se data wapis ----------
  async pullBills() {
    const out = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await sb.from("bills").select("data")
        .eq("shop_id", this.user.id).order("created_at", { ascending: false }).range(from, from + 999);
      if (error) throw error;
      (data || []).forEach(r => out.push({ ...r.data, synced: true }));
      if (!data || data.length < 1000) break;
    }
    return out;
  },

  // Local data na ho to bana lo (naya account) ya cloud se le aao (naya phone)
  async prepareLocal() {
    const d = DB.data;
    if (d.settings) return true;
    if (!this.shopFull) return false;      // pehli baar internet zaroori
    const s = this.shopFull, p = s.profile || {};
    if (p.settings) {
      try {
        const bills = await this.pullBills();
        d.settings = p.settings; d.items = p.items || []; d.payments = p.payments || [];
        d.bills = bills;
        d.billCounter = Math.max(p.billCounter || 0, ...bills.map(b => b.no || 0));
        DB.save({ noDirty: true });
      } catch (e) { d.settings = null; return false; }
    } else {
      const type = BUSINESS_TYPES[s.business_type] ? s.business_type : "restaurant";
      d.settings = {
        type, shopName: s.shop_name, address: s.address || "", phone: s.owner_phone || "",
        logo: "", currency: "Rs", taxPercent: 0, servicePercent: 0, paper: "80",
        footer: "Shukriya! Dobara tashreef layein."
      };
      d.items = BUSINESS_TYPES[type].sampleItems.map(i => ({ id: DB.uid(), batch: "", expiry: "", stock: "", ...i }));
      DB.save();
    }
    return true;
  },

  // ---------- sync ----------
  pending() {
    const d = DB.data;
    return d.bills.filter(b => b.synced !== true).length + (d.deletedBills || []).length + (d.dirty ? 1 : 0);
  },

  schedule(ms) {
    clearTimeout(this.t);
    this.t = setTimeout(() => this.sync(), ms || 2500);
    if (typeof updateSyncBadge === "function") updateSyncBadge();
  },

  // force = true sirf "Abhi sync karein" / logout ke liye (backoff ignore, lekin kam az kam 3 second ka waqfa)
  async sync(force) {
    if (this.syncing || !this.user || !DB.data || !DB.data.settings) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    if (this.settings.maintenance) return false;               // server maintenance: bills phone mein jama rehte hain
    const t0 = Date.now(), gap = force ? this.FORCE_GAP : this.MIN_GAP;
    if (!force && t0 < this.nextOk) return false;              // backoff chal raha hai
    if (t0 - this.lastRun < gap) {                             // bohat jaldi jaldi: thori der baad dobara
      if (!force && this.pending()) this.schedule(gap - (t0 - this.lastRun) + 200);
      return false;
    }
    // Kuch bhejna nahi aur haal hi mein server se check ho chuka ho to server ko tang na karo.
    // Chalti subscription: 5 minute mein ek baar (saath mein "last seen" bhi). Lock screen par: har 1 minute (renew jaldi pakadne ke liye).
    if (!force && this.pending() === 0 && t0 - (this.lastRefreshAt || 0) < (this.access().ok ? 300e3 : 60e3)) return true;
    this.lastRun = t0;
    this.syncing = true;
    let ok = true;
    const before = this.access().ok;
    try {
      const got = await this.refreshShop();
      if (!got) { ok = false; }
      else if (!this.noShop) {
        const d = DB.data, uid = this.user.id;

        // 1. delete hue bills
        if (d.deletedBills.length) {
          const ids = [...d.deletedBills];
          const { error } = await sb.from("bills").delete().eq("shop_id", uid).in("id", ids);
          if (!error) d.deletedBills = d.deletedBills.filter(x => !ids.includes(x)); else ok = false;
        }

        // 2. dukaan ki settings / items / udhaar payments + last_seen
        const upd = { last_seen: new Date().toISOString() };
        const rev = d.rev;
        const sendProfile = d.dirty;
        if (sendProfile) {
          upd.profile = { settings: d.settings, items: d.items, payments: d.payments, billCounter: d.billCounter };
          upd.shop_name = d.settings.shopName || this.shop.shop_name;
          upd.owner_phone = d.settings.phone || "";
          upd.address = d.settings.address || "";
          upd.business_type = d.settings.type;
        }
        const r1 = await sb.from("shops").update(upd).eq("id", uid);
        if (r1.error) { ok = false; this.lastError = r1.error.message || ""; }
        else if (sendProfile && d.rev === rev) d.dirty = false;

        // 3. naye / badle hue bills (chhote batches, darmiyan mein thora waqfa)
        if (ok && this.access().ok) {
          const pend = d.bills.filter(b => b.synced !== true);
          for (let i = 0; i < pend.length; i += this.BATCH) {
            if (i > 0) await new Promise(r => setTimeout(r, this.BATCH_PAUSE));
            const chunk = pend.slice(i, i + this.BATCH);
            const rows = chunk.map(b => {
              const { synced, ...rest } = b;
              return { shop_id: uid, id: b.id, bill_no: b.no, total: b.total, paid: b.paid, created_at: b.date, data: rest };
            });
            const { error } = await sb.from("bills").upsert(rows);
            if (error) { ok = false; this.lastError = error.message || ""; break; }
            chunk.forEach(b => { b.synced = true; });
          }
        }
        DB.save({ noDirty: true });
        try { localStorage.setItem("dukaan_lastsync_" + uid, String(Date.now())); } catch (e) { /* ignore */ }
      }
    } catch (e) {
      ok = false; this.lastError = (e && e.message) || String(e);
    } finally {
      this.syncing = false;
    }
    if (ok) { this.failCount = 0; this.nextOk = 0; }
    else this.noteFailure(this.lastError);
    if (typeof updateSyncBadge === "function") updateSyncBadge();
    if (before !== this.access().ok && this.onAccessChange) this.onAccessChange();
    return ok;
  },

  lastSync() {
    try { return +localStorage.getItem("dukaan_lastsync_" + this.user.id) || 0; } catch (e) { return 0; }
  },

  // Har dukaan ka timer alag waqt par chalta hai (jitter), taake sab ek saath server par na ayen.
  // Tab chhupa ho to auto-sync nahi hota. Waqfa admin se aata hai (30 se 600 second).
  startAutoSync() {
    if (this.timer) return;
    this.timer = true;
    this.loadSettingsCache();
    const tick = async () => {
      if (!document.hidden) { await this.fetchSettings(); await this.sync(); }
      setTimeout(tick, this.jitter(this.interval()));
    };
    window.addEventListener("online", () => { this.nextOk = 0; this.sync(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.sync(); });
    this.fetchSettings(true).then(() => this.sync());
    setTimeout(tick, this.jitter(this.interval()));
  }
};
