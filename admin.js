// admin.js - admin page ka code (CSP ke liye alag file)
"use strict";
// Admin ka session dukaandaar app se alag save hota hai
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: "sb-dukaan-admin" } });
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "Rs " + Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 0 });
const fmt = iso => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-";
const fmtT = iso => iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
const TYPE = { restaurant: "🍽️ Restaurant", mobile: "📱 Mobile Repair", pharmacy: "💊 Pharmacy" };

const S = { shops: [], pays: [], stats: {}, filter: "all", q: "", tab: "shops" };

function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400); }

// ---------------- login ----------------
function showLogin(msg) {
  $("#root").innerHTML = `
  <form class="login" id="loginForm">
    <h2>🔐 Admin login</h2>
    <input name="email" type="email" placeholder="Email" required autocomplete="username">
    <input name="password" type="password" placeholder="Password" required autocomplete="current-password">
    ${msg ? `<div class="err">${esc(msg)}</div>` : ""}
    <button class="btn" style="width:100%;margin-top:8px">Login</button>
  </form>`;
  $("#loginForm").onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: fd.get("email").trim(), password: fd.get("password") });
    if (error) return showLogin("Email ya password galat hai");
    await afterLogin();
  };
}

async function enter() {
  const { data, error } = await sb.rpc("is_admin");
  if (error || data !== true) {
    await sb.auth.signOut();
    return showLogin("Yeh account admin nahi hai");
  }
  S.loggedIn = true; bumpIdle();
  await load();
}

// 20 minute koi kaam na ho to khud logout
let idleT;
function bumpIdle() {
  clearTimeout(idleT);
  idleT = setTimeout(() => { if (S.loggedIn) { toast("Der tak koi kaam nahi hua, logout ho gaya"); logout(); } }, 20 * 60e3);
}
["click", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, () => { if (S.loggedIn) bumpIdle(); }, { passive: true }));

// ---------------- data ----------------
async function load() {
  $("#root").innerHTML = `<p class="wrap muted">Load ho raha hai...</p>`;
  const [a, b, c] = await Promise.all([
    sb.rpc("admin_list_shops"),
    sb.from("payments").select("*").order("created_at", { ascending: false }).limit(5000),
    sb.rpc("admin_shop_stats")
  ]);
  if (a.error || b.error || c.error) {
    const e = a.error || b.error || c.error;
    $("#root").innerHTML = `<div class="wrap"><p class="err">Data nahi aaya: ${esc(e.message)}</p><button class="btn" data-do="load">Dobara</button></div>`;
    return;
  }
  S.shops = a.data; S.pays = b.data;
  S.stats = {}; (c.data || []).forEach(r => { S.stats[r.shop_id] = r; });
  draw();
}

// Har dukaan ki halat
function info(s) {
  const now = Date.now(), exp = Date.parse(s.expires_at);
  const left = Math.ceil((exp - now) / 864e5);
  const paid = S.pays.some(p => p.shop_id === s.id);
  let state;
  if (s.status === "blocked") state = "blocked";
  else if (exp <= now) state = "expired";
  else if (!paid) state = "trial";
  else state = "paid";
  return { left, paid, state, soon: s.status === "active" && exp > now && left <= 3 };
}

function matches(s) {
  const i = info(s), f = S.filter, q = S.q.trim().toLowerCase();
  if (q && !(s.shop_name.toLowerCase().includes(q) || (s.owner_phone || "").includes(q) || (s.address || "").toLowerCase().includes(q))) return false;
  if (f === "all") return true;
  if (f === "soon") return i.soon;
  return i.state === f;
}

// ---------------- screens ----------------
function draw() {
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const infos = S.shops.map(info);
  const count = st => infos.filter(i => i.state === st).length;
  const monthInc = S.pays.filter(p => Date.parse(p.created_at) >= m0).reduce((a, p) => a + +p.amount, 0);
  const totalInc = S.pays.reduce((a, p) => a + +p.amount, 0);
  const today = new Date().toDateString();
  const newToday = S.shops.filter(s => new Date(s.created_at).toDateString() === today).length;

  $("#root").innerHTML = `
  <div class="top"><b>🧾 Dukaan Bill - Admin</b>
    <div><button class="btn ghost sm" data-do="load">🔄 Refresh</button> <button class="btn ghost sm" data-do="logout">Logout</button></div></div>
  <div class="wrap">
    <div class="cards">
      <div class="card"><small>Kul dukaanein</small><b>${S.shops.length}</b></div>
      <div class="card"><small>Paid (chal rahi)</small><b>${count("paid")}</b></div>
      <div class="card"><small>Trial par</small><b>${count("trial")}</b></div>
      <div class="card r"><small>Expire ho chuki</small><b>${count("expired")}</b></div>
      <div class="card w"><small>3 din mein expire</small><b>${infos.filter(i => i.soon).length}</b></div>
      <div class="card r"><small>Blocked</small><b>${count("blocked")}</b></div>
      <div class="card"><small>Aaj naye</small><b>${newToday}</b></div>
      <div class="card"><small>Is mahine ki kamai</small><b>${money(monthInc)}</b></div>
      <div class="card"><small>Kul kamai</small><b>${money(totalInc)}</b></div>
    </div>
    <div class="tabs">
      <button class="chip ${S.tab === "shops" ? "on" : ""}" data-do="tab" data-a="shops">Dukaanein</button>
      <button class="chip ${S.tab === "pays" ? "on" : ""}" data-do="tab" data-a="pays">Payments</button>
      <button class="chip ${S.tab === "traffic" ? "on" : ""}" data-do="tab" data-a="traffic">🚦 Traffic</button>
      <button class="chip ${S.tab === "audit" ? "on" : ""}" data-do="tab" data-a="audit">📜 Activity</button>
    </div>
    <div id="body"></div>
  </div>`;
  S.tab === "shops" ? drawShops() : S.tab === "pays" ? drawPays() : S.tab === "audit" ? drawAudit() : drawTraffic();
}

// ---------------- traffic control ----------------
async function drawTraffic() {
  $("#body").innerHTML = `<p class="muted">Load ho raha hai...</p>`;
  const [a, b] = await Promise.all([sb.rpc("admin_traffic_stats"), sb.rpc("admin_get_settings")]);
  if (a.error || b.error) {
    $("#body").innerHTML = `<p class="err">Masla: ${esc((a.error || b.error).message)}<br>Agar "function not found" likha ho to supabase-setup.sql dobara Run karein.</p>`;
    return;
  }
  const t = a.data, c = b.data;
  const card = (l, v, cls) => `<div class="card ${cls || ""}"><small>${l}</small><b>${v}</b></div>`;
  $("#body").innerHTML = `
  <div class="between"><h3 style="margin:6px 0">Live traffic</h3><button class="btn ghost sm" data-do="drawTraffic">🔄 Refresh</button></div>
  <div class="cards">
    ${card("Abhi active (5 min)", t.active_5m)}
    ${card("Pichle 1 ghante mein", t.active_1h)}
    ${card("Pichle 24 ghante mein", t.active_24h)}
    ${card("Kul dukaanein", t.shops_total)}
    ${card("Bills upload (1 ghanta)", t.bills_1h)}
    ${card("Bills upload (24 ghante)", t.bills_24h)}
    ${card("Kul bills", t.bills_total)}
    ${card("Database size", t.db_mb + " MB", t.db_mb > 400 ? "r" : "")}
  </div>
  <p class="muted">Supabase free plan: 500 MB database. Size 400 MB se upar jaye to laal ho jata hai.</p>
  <div class="card" style="margin:10px 0">
    <h3 style="margin:0 0 6px">Sab se masroof dukaanein (24 ghante)</h3>
    ${(t.busiest || []).length ? t.busiest.map(x => `<div class="between" style="padding:3px 0"><span>${esc(x.shop_name)}</span><span style="font-weight:700">${x.bills_24h} bills</span></div>`).join("") : `<p class="muted">Abhi koi upload nahi.</p>`}
  </div>
  <form id="tf" class="card">
    <h3 style="margin:0 0 8px">🚦 Traffic control</h3>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="maint" style="width:auto;margin:0" ${c.maintenance ? "checked" : ""}> 🛠️ Maintenance mode</label>
    <p class="muted" style="margin:2px 0 6px">Cloud upload sab ke liye ruk jata hai. Dukaandaar offline bills banate rehte hain, aur maintenance khatam hone par bills khud upload ho jate hain.</p>
    <input name="msg" placeholder="Dukaandaaron ko message (optional)" maxlength="300" value="${esc(c.maintenance_msg)}">
    <div class="row">
      <label>Sync waqfa (second, 30 se 600)<input name="sync" type="number" min="30" max="600" required value="${c.sync_seconds}"></label>
      <label>Max writes / dukaan / minute<input name="max" type="number" min="60" max="100000" required value="${c.max_writes_per_min}"></label>
    </div>
    <p class="muted" style="margin:4px 0 8px">Server par load barh jaye to sync waqfa 300-600 kar dein. Dukaanein dheere dheere sync karengi. Writes ki limit koi ek dukaan ko server par bohat zyada bojh dalne se rokti hai (normal dukaan ko rokne ki zaroorat nahi, 1200 theek hai).</p>
    <button class="btn">Save</button>
  </form>`;
  $("#tf").onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target), on = fd.get("maint") === "on";
    if (on && !c.maintenance && !confirm("Maintenance on karein? Sab dukaanon ka cloud upload ruk jayega.")) return;
    const btn = e.target.querySelector(".btn"); btn.disabled = true;
    const { error } = await sb.rpc("admin_set_settings", { p_maintenance: on, p_msg: fd.get("msg") || "", p_sync: parseInt(fd.get("sync")), p_max: parseInt(fd.get("max")) });
    btn.disabled = false;
    if (error) return toast("Masla: " + error.message);
    toast("Save ho gaya ✅"); drawTraffic();
  };
}

function drawShops() {
  const F = [["all", "Sab"], ["paid", "Paid"], ["trial", "Trial"], ["soon", "Jaldi expire"], ["expired", "Expired"], ["blocked", "Blocked"]];
  $("#body").innerHTML = `
  <div class="bar">
    <input id="q" placeholder="🔍 Naam, phone ya address" value="${esc(S.q)}">
    ${F.map(([k, l]) => `<button class="chip ${S.filter === k ? "on" : ""}" data-do="filter" data-a="${k}">${l}</button>`).join("")}
  </div>
  <div class="tbl"><table>
    <thead><tr><th>Dukaan</th><th>Business</th><th>Register</th><th>Subscription</th><th class="r">Bills</th><th class="r">Sale</th><th>Aakhri bill / use</th><th>Kaam</th></tr></thead>
    <tbody id="rows"></tbody></table></div>`;
  $("#q").oninput = e => { S.q = e.target.value; drawRows(); };
  drawRows();
}

function stateTag(s) {
  const i = info(s);
  if (i.state === "blocked") return `<span class="tag red">Blocked</span>`;
  if (i.state === "expired") return `<span class="tag red">Expired ${Math.abs(i.left)} din pehle</span>`;
  const t = i.paid ? `<span class="tag ok">Paid</span>` : `<span class="tag trial">Trial</span>`;
  return t + ` <span class="tag ${i.soon ? "amber" : ""}">${i.left} din baqi</span>`;
}

function drawRows() {
  const list = S.shops.filter(matches);
  $("#rows").innerHTML = list.length ? list.map(s => {
    const st = S.stats[s.id] || {};
    return `<tr>
      <td><b>${esc(s.shop_name)}</b><br><span class="muted">${esc(s.owner_phone)}</span><br><span class="muted">${esc(s.address)}</span></td>
      <td>${TYPE[s.business_type] || esc(s.business_type)}</td>
      <td>${fmt(s.created_at)}</td>
      <td>${stateTag(s)}<br><span class="muted">tak: ${fmt(s.expires_at)}</span></td>
      <td class="r">${st.bill_count || 0}</td>
      <td class="r">${money(st.total_sales)}</td>
      <td>${st.last_bill_at ? fmtT(st.last_bill_at) : "-"}<br><span class="muted">use: ${s.last_seen ? fmtT(s.last_seen) : "-"}</span></td>
      <td><div class="acts">
        <button class="btn sm" data-do="renewDlg" data-a="${s.id}">➕ Renew</button>
        <button class="btn ghost sm" data-do="detail" data-a="${s.id}">Detail</button>
        ${s.status === "blocked"
          ? `<button class="btn ghost sm" data-do="setStatus" data-a="${s.id}" data-b="active">Unblock</button>`
          : `<button class="btn red sm" data-do="setStatus" data-a="${s.id}" data-b="blocked">Block</button>`}
        ${s.owner_phone ? `<a class="btn ghost sm" style="text-decoration:none" target="_blank" href="${wa(s)}">💬</a>` : ""}
      </div></td></tr>`;
  }).join("") : `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">Koi dukaan nahi mili</td></tr>`;
}

function drawPays() {
  const name = id => (S.shops.find(s => s.id === id) || {}).shop_name || "(deleted)";
  $("#body").innerHTML = `<div class="tbl"><table>
    <thead><tr><th>Tareekh</th><th>Dukaan</th><th class="r">Raqam</th><th class="r">Din</th><th>Note</th></tr></thead>
    <tbody>${S.pays.length ? S.pays.map(p => `<tr><td>${fmtT(p.created_at)}</td><td>${esc(name(p.shop_id))}</td><td class="r">${money(p.amount)}</td><td class="r">${p.days}</td><td>${esc(p.note)}</td></tr>`).join("")
      : `<tr><td colspan="5" class="muted" style="text-align:center;padding:24px">Abhi koi payment nahi</td></tr>`}</tbody></table></div>`;
}

function waNum(p) { let d = String(p || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "92" + d.slice(1); return d; }
function wa(s) {
  const i = info(s);
  const msg = i.state === "expired" ? `Assalam o Alaikum, ${s.shop_name} ka Dukaan Bill subscription khatam ho gaya hai. Renew karwa lein.`
    : i.soon ? `Assalam o Alaikum, ${s.shop_name} ka Dukaan Bill subscription ${i.left} din mein khatam ho raha hai. Renew karwa lein.`
    : `Assalam o Alaikum ${s.shop_name}.`;
  return "https://wa.me/" + waNum(s.owner_phone) + "?text=" + encodeURIComponent(msg);
}

// ---------------- actions ----------------
function closeDlg() { $("#dlg") && $("#dlg").remove(); }
function dlg(html) {
  closeDlg();
  const d = document.createElement("div");
  d.id = "dlg"; d.className = "overlay";
  d.innerHTML = `<div class="sheet">${html}</div>`;
  d.onclick = e => { if (e.target === d) closeDlg(); };
  document.body.appendChild(d);
}

function renewDlg(id) {
  const s = S.shops.find(x => x.id === id);
  dlg(`
  <h3>➕ Renew: ${esc(s.shop_name)}</h3>
  <p class="muted">Abhi expiry: ${fmt(s.expires_at)}. Din purani expiry ke baad se jurte hain (agar expire ho chuki ho to aaj se).</p>
  <form id="rf">
    <div class="row">
      <label>Din<input name="days" type="number" min="1" value="30" required></label>
      <label>Raqam (Rs)<input name="amount" type="number" min="0" step="any" value="1500" required></label>
    </div>
    <label>Note<input name="note" placeholder="Jaise: Easypaisa / cash"></label>
    <div class="row" style="margin-top:10px"><button class="btn">Renew karein</button><button type="button" class="btn ghost" data-do="closeDlg">Cancel</button></div>
  </form>`);
  $("#rf").onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector(".btn"); btn.disabled = true;
    const { error } = await sb.rpc("admin_extend", { p_shop: id, p_days: parseInt(fd.get("days")), p_amount: +fd.get("amount"), p_note: fd.get("note") || "" });
    if (error) { btn.disabled = false; return toast("Masla: " + error.message); }
    closeDlg(); toast("Renew ho gaya ✅"); await load();
  };
}

async function setStatus(id, status) {
  const s = S.shops.find(x => x.id === id);
  if (!confirm((status === "blocked" ? "Block" : "Unblock") + " karein: " + s.shop_name + "?")) return;
  const { error } = await sb.rpc("admin_set_status", { p_shop: id, p_status: status });
  if (error) return toast("Masla: " + error.message);
  toast(status === "blocked" ? "Block ho gaya" : "Unblock ho gaya"); await load();
}

function detail(id) {
  const s = S.shops.find(x => x.id === id), st = S.stats[id] || {};
  const pays = S.pays.filter(p => p.shop_id === id);
  dlg(`
  <div class="between"><h3>${esc(s.shop_name)}</h3><button class="btn ghost sm" data-do="closeDlg">✕</button></div>
  <p>${TYPE[s.business_type] || ""}<br>📞 ${esc(s.owner_phone)}<br>📍 ${esc(s.address) || "-"}</p>
  <p>Register: ${fmt(s.created_at)}<br>Subscription: ${stateTag(s)} (tak: ${fmt(s.expires_at)})<br>
  Bills: <b>${st.bill_count || 0}</b> | Sale: <b>${money(st.total_sales)}</b><br>Aakhri use: ${fmtT(s.last_seen)}</p>
  <h4>Payments</h4>
  ${pays.length ? pays.map(p => `<div class="between"><span>${fmtT(p.created_at)} - ${p.days} din ${p.note ? "(" + esc(p.note) + ")" : ""}</span><b>${money(p.amount)}</b></div>`).join("") : `<p class="muted">Abhi koi payment nahi.</p>`}
  <p class="muted" style="margin-top:12px">Password reset abhi nahi bana.</p>`);
}

async function logout() { S.loggedIn = false; clearTimeout(idleT); await sb.auth.signOut(); showLogin(); }


// ---------------- 2-step login (authenticator app) ----------------
async function afterLogin() {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return showLogin("Login check nahi ho saka: " + error.message);
  if (data.currentLevel === "aal2") return enter();
  if (data.nextLevel === "aal2") return showMfaCode();
  return showMfaEnroll();
}

function mfaShell(inner, msg) {
  $("#root").innerHTML = `<form class="login" id="mfaForm">${inner}
    ${msg ? `<div class="err">${esc(msg)}</div>` : ""}
    <input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6 harf ka code" required autocomplete="one-time-code">
    <button class="btn" style="width:100%;margin-top:8px">Tasdeeq karein</button>
    <button type="button" class="btn ghost" style="width:100%;margin-top:6px" data-do="logout">Logout</button>
  </form>`;
}

async function verifyCode(factorId, code) {
  const ch = await sb.auth.mfa.challenge({ factorId });
  if (ch.error) return ch.error.message;
  const v = await sb.auth.mfa.verify({ factorId, challengeId: ch.data.id, code });
  return v.error ? "Code galat hai ya purana ho gaya" : null;
}

async function showMfaCode(msg) {
  const { data, error } = await sb.auth.mfa.listFactors();
  const f = data && data.totp && data.totp[0];
  if (error || !f) return showMfaEnroll();
  mfaShell(`<h2>🔐 2-step login</h2><p class="muted">Apni authenticator app (Google Authenticator, Authy) ka 6 harf ka code likhein.</p>`, msg);
  $("#mfaForm").onsubmit = async e => {
    e.preventDefault();
    const bad = await verifyCode(f.id, new FormData(e.target).get("code").trim());
    if (bad) return showMfaCode(bad);
    await enter();
  };
}

async function showMfaEnroll(msg) {
  const ls = await sb.auth.mfa.listFactors();
  for (const f of (ls.data && ls.data.all) || []) {
    if (f.status === "unverified") await sb.auth.mfa.unenroll({ factorId: f.id });
  }
  const en = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Admin " + Date.now() });
  if (en.error) return showLogin("2-step setup nahi ho saka: " + en.error.message);
  const { id, totp } = en.data;
  mfaShell(`<h2>🔐 2-step login set karein</h2>
    <p class="muted">1. Phone par Google Authenticator ya Authy kholen.<br>2. Neeche ka QR code scan karein.<br>3. App mein jo 6 harf ka code aaye wo likhein.</p>
    <div style="text-align:center"><img alt="QR code" src="${esc(totp.qr_code)}" width="180" height="180"></div>
    <p class="muted" style="word-break:break-all">Scan na ho to yeh key app mein likhein:<br><b>${esc(totp.secret)}</b></p>`, msg);
  $("#mfaForm").onsubmit = async e => {
    e.preventDefault();
    const bad = await verifyCode(id, new FormData(e.target).get("code").trim());
    if (bad) return showMfaEnroll(bad);
    await enter();
  };
}

// ---------------- activity (audit log) ----------------
async function drawAudit() {
  $("#body").innerHTML = `<p class="muted">Load ho raha hai...</p>`;
  const { data, error } = await sb.rpc("admin_audit");
  if (error) { $("#body").innerHTML = `<p class="err">Masla: ${esc(error.message)}<br>Agar "function not found" likha ho to supabase-setup.sql dobara Run karein.</p>`; return; }
  const L = { renew: "➕ Renew", block: "🚫 Block", unblock: "✅ Unblock", settings: "🚦 Traffic settings" };
  const what = r => {
    const d = r.detail || {};
    if (r.action === "renew") return `${d.days} din, ${money(d.amount)}`;
    if (r.action === "settings") return `maintenance ${d.maintenance ? "ON" : "off"}, sync ${d.sync_seconds}s, limit ${d.max_writes}`;
    return "";
  };
  $("#body").innerHTML = `<div class="tbl"><table>
    <thead><tr><th>Waqt</th><th>Kaam</th><th>Dukaan</th><th>Tafseel</th></tr></thead>
    <tbody>${(data || []).length ? data.map(r => `<tr><td>${fmtT(r.at)}</td><td>${L[r.action] || esc(r.action)}</td><td>${esc(r.shop_name || "-")}</td><td>${esc(what(r))}</td></tr>`).join("")
      : `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Abhi koi record nahi</td></tr>`}</tbody></table></div>
    <p class="muted">Aakhri 200 kaam. Yeh record koi mita nahi sakta.</p>`;
}

// ---------------- buttons (CSP ke liye inline onclick nahi) ----------------
const DO = {
  load: () => load(), logout: () => logout(), drawTraffic: () => drawTraffic(), closeDlg: () => closeDlg(),
  renewDlg: a => renewDlg(a), detail: a => detail(a), setStatus: (a, b) => setStatus(a, b),
  tab: a => { S.tab = a; draw(); }, filter: a => { S.filter = a; drawShops(); }
};
document.addEventListener("click", e => {
  const el = e.target.closest("[data-do]");
  if (el && DO[el.dataset.do]) DO[el.dataset.do](el.dataset.a, el.dataset.b);
});

// ---------------- start ----------------
(async () => {
  const { data } = await sb.auth.getSession();
  if (data && data.session) await afterLogin(); else showLogin();
})();
