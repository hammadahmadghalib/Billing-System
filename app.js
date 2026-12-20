// ============================================================
// app.js  -  poori app ki screens aur logic
// ============================================================
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const state = { tab: "bill", cart: [], search: "", cat: "all", editItemId: null, billSearch: "", itemFilter: "", draft: null, authMode: "login" };
const cfgNow = () => BUSINESS_TYPES[DB.data.settings.type];
const busy = (f, on) => f.querySelectorAll("button").forEach(b => { b.disabled = on; });

// ---------- password aur login ki hifazat ----------
const PW_RULE = "Password kam az kam 8 harf ka ho, aur is mein harf aur number dono hon";
const strongPw = p => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

// 5 galat password ke baad 60 second ka intezar (asli rok-tham Supabase ka server karta hai, yeh sirf dukaandaar ko bachane ke liye hai)
function loginLocked() {
  try {
    const until = +localStorage.getItem("dukaan_lock_until") || 0;
    return until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
  } catch (e) { return 0; }
}
function loginFailed() {
  try {
    const n = (+localStorage.getItem("dukaan_fails") || 0) + 1;
    if (n >= 5) { localStorage.setItem("dukaan_lock_until", String(Date.now() + 60e3)); localStorage.setItem("dukaan_fails", "0"); }
    else localStorage.setItem("dukaan_fails", String(n));
  } catch (e) { /* ignore */ }
}
function loginOk() {
  try { localStorage.removeItem("dukaan_fails"); localStorage.removeItem("dukaan_lock_until"); } catch (e) { /* ignore */ }
}

function toast(m) {
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 2300);
}

function newDraft() {
  const extra = {};
  cfgNow().extraFields.forEach(f => { extra[f.key] = f.type === "select" ? f.options[0] : ""; });
  return { name: "", phone: "", extra, discount: "", paid: "" };
}

function calc() {
  const s = DB.data.settings, cfg = cfgNow();
  const subtotal = r2(sum(state.cart, l => l.price * l.qty));
  const discount = r2(Math.min(Math.max(+state.draft.discount || 0, 0), subtotal));
  const base = subtotal - discount;
  const service = cfg.serviceCharge ? r2(base * (+s.servicePercent || 0) / 100) : 0;
  const tax = r2((base + service) * (+s.taxPercent || 0) / 100);
  const total = r2(base + service + tax);
  const raw = state.draft.paid;
  const paid = (raw === "" || raw == null) ? total : r2(Math.min(Math.max(+raw || 0, 0), total));
  return { subtotal, discount, service, tax, total, paid, due: r2(total - paid) };
}

// ------------------------------------------------------------
// Main render
// ------------------------------------------------------------
function render() {
  if (!Cloud.user) return renderAuth();
  if (Cloud.noShop) return renderLocked({ reason: "noshop" });
  if (!DB.data.settings) return renderLocked({ reason: "first" });
  const a = Cloud.access();
  if (!a.ok) return renderLocked(a);
  renderMain();
}

function loginFormHTML() {
  return `
  <form id="loginForm" class="card">
    <input name="phone" type="tel" inputmode="numeric" placeholder="Phone number *" required autocomplete="username">
    <input name="password" type="password" placeholder="Password *" required autocomplete="current-password">
    <label class="chk"><input type="checkbox" data-act="showPass"> Password dikhayen</label>
    <button class="btn big">Login</button>
  </form>`;
}

function registerFormHTML() {
  return `
  <form id="registerForm" class="card">
    <div class="types">
      ${Object.entries(BUSINESS_TYPES).map(([k, v], i) => `
        <label class="type"><input type="radio" name="type" value="${k}" ${i === 0 ? "checked" : ""}>
        <span><em>${v.icon}</em><b>${v.label}</b></span></label>`).join("")}
    </div>
    <input name="shopName" placeholder="Dukaan ka naam *" required>
    <input name="address" placeholder="Address">
    <input name="phone" type="tel" inputmode="numeric" placeholder="Phone number * (yehi login hoga)" required autocomplete="username">
    <input name="password" type="password" placeholder="Password * (8+ harf, harf aur number dono)" required minlength="8" autocomplete="new-password">
    <label class="chk"><input type="checkbox" data-act="showPass"> Password dikhayen</label>
    <button class="btn big">Account banayein (${TRIAL_DAYS} din free)</button>
  </form>`;
}

function renderAuth(note) {
  const reg = state.authMode === "register";
  $("#app").innerHTML = `
  <div class="page narrow">
    <h1>🧾 Dukaan Bill</h1>
    <div class="seg">
      <button class="${!reg ? "on" : ""}" data-act="authMode" data-id="login">Login</button>
      <button class="${reg ? "on" : ""}" data-act="authMode" data-id="register">Naya account</button>
    </div>
    ${note ? `<div class="card note">${esc(note)}</div>` : ""}
    ${reg ? registerFormHTML() : loginFormHTML()}
  </div>`;
}

function renderLocked(a) {
  const M = {
    expired: ["⏰ Subscription khatam", "Software dobara chalane ke liye renew karwayein. Aapka data mehfooz hai. Renew hone ke baad \"Dobara check karein\" dabayen."],
    blocked: ["🚫 Account band hai", "Aap ka account band kar diya gaya hai. Maalik se rabta karein."],
    needs_online: ["📶 Internet se jodein", "Subscription check karne ke liye internet zaroori hai (har " + OFFLINE_GRACE_DAYS + " din mein ek baar)."],
    first: ["📶 Pehli baar internet chahiye", "Aap ka data cloud se lene ke liye internet se jodein."],
    noshop: ["⚠️ Yeh dukaan ka account nahi", "Is account ki koi dukaan nahi mili. Dukaandaar wale account se login karein."]
  };
  const [h, p] = M[a.reason] || M.needs_online;
  const canBackup = DB.data && DB.data.settings;
  $("#app").innerHTML = `
  <div class="page narrow">
    <h1>${h}</h1>
    <p>${p}</p>
    <div class="card">
      ${(a.reason === "expired" || a.reason === "blocked") ? `<p>Rabta: <b>${esc(OWNER_CONTACT)}</b></p>` : ""}
      <button class="btn big" data-act="recheck">🔄 Dobara check karein</button>
      ${canBackup ? `<button class="btn ghost" data-act="backup">Apna data backup download karein</button>` : ""}
      <button class="btn ghost" data-act="logout">Logout</button>
    </div>
  </div>`;
}

function updateSyncBadge() {
  const el = $("#syncBadge");
  if (!el || !DB.data || !Cloud.user) return;
  const n = Cloud.pending();
  el.textContent = Cloud.settings.maintenance ? "🛠️ maintenance" : n ? (navigator.onLine === false ? "⏳ offline" : "⏳ sync") : "☁️ ✓";
  const bar = $("#noticeBar");
  if (bar) {
    bar.innerHTML = Cloud.settings.maintenance
      ? `<div class="notice">🛠️ Server maintenance chal rahi hai. Aap bills banate rahein, woh phone mein mehfooz hain aur baad mein khud upload ho jayenge.${Cloud.settings.message ? "<br><b>" + esc(Cloud.settings.message) + "</b>" : ""}</div>`
      : "";
  }
}

async function startSession() {
  DB.setUser(Cloud.user.id);
  await DB.load();
  Cloud.loadCache();
  state.cart = []; state.draft = null; state.tab = "bill";
  await Cloud.refreshShop();
  await Cloud.prepareLocal();
  Cloud.onAccessChange = () => render();
  render();
  Cloud.startAutoSync();
}

async function boot() {
  $("#app").innerHTML = `<div class="page c"><h2>🧾 Dukaan Bill</h2><p class="muted">Load ho raha hai...</p></div>`;
  bindEvents();
  const u = await Cloud.init();
  if (!u) return renderAuth();
  await startSession();
}

function renderMain() {
  const s = DB.data.settings, cfg = cfgNow();
  const days = Cloud.access().days || 0;
  const tab = (id, icon, label) =>
    `<button class="tab ${state.tab === id ? "on" : ""}" data-act="tab" data-id="${id}"><span>${icon}</span>${label}</button>`;
  $("#app").innerHTML = `
  <header class="top">
    <div class="brand">${s.logo ? `<img src="${s.logo}" alt="">` : ""}<b>${esc(s.shopName)}</b></div>
    <span><span id="syncBadge" class="badge"></span> <span class="badge ${days <= 3 ? "warn" : ""}">${days} din baqi</span></span>
  </header>
  <div id="noticeBar"></div>
  <main id="page"></main>
  <nav class="tabs">
    ${tab("bill", "🧾", "Bill")}${tab("items", "📦", cfg.itemsTab)}${tab("bills", "📚", "Bills")}${tab("ledger", "📒", "Udhaar")}${tab("settings", "⚙️", "Settings")}
  </nav>
  <div id="modal"></div>`;
  updateSyncBadge();
  renderPage();
}

function renderPage() {
  if (!state.draft) state.draft = newDraft();
  ({ bill: pageBill, items: pageItems, bills: pageBills, ledger: pageLedger, settings: pageSettings })[state.tab]();
}

// ------------------------------------------------------------
// Tab 1: Naya Bill
// ------------------------------------------------------------
function fieldHTML(f) {
  const v = state.draft.extra[f.key] ?? "";
  if (f.type === "select") {
    return `<label class="fl">${f.label}<select data-x="${f.key}">${f.options.map(o => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("")}</select></label>`;
  }
  return `<label class="fl">${f.label}<input data-x="${f.key}" type="${f.type || "text"}" placeholder="${f.label}" value="${esc(v)}"></label>`;
}

function pageBill() {
  const cfg = cfgNow(), d = state.draft;
  $("#page").innerHTML = `
  <section class="card">
    <div class="row"><input data-d="name" placeholder="Customer ka naam" value="${esc(d.name)}"><input data-d="phone" type="tel" placeholder="Phone" value="${esc(d.phone)}"></div>
    <div class="grid2">${cfg.extraFields.map(fieldHTML).join("")}</div>
  </section>
  <section class="card">
    <input id="itemSearch" placeholder="🔍 Item search karein" value="${esc(state.search)}">
    <div id="cats" class="chips"></div>
    <div id="itemGrid" class="items"></div>
    <button class="link" data-act="customItem">+ Custom item (naam aur price)</button>
  </section>
  <section class="card"><div id="cart"></div></section>
  <section class="card">
    <div class="row">
      <label class="fl">Discount<input data-d="discount" type="number" min="0" step="any" placeholder="0" value="${esc(d.discount)}"></label>
      <label class="fl">Paid / Advance<input data-d="paid" type="number" min="0" step="any" placeholder="${esc(cfg.paidHint)}" value="${esc(d.paid)}"></label>
    </div>
    <div id="sumBox"></div>
  </section>
  <div class="actions">
    <button class="btn big" data-act="savePrint">🖨️ Save &amp; Print</button>
    <button class="btn ghost" data-act="saveWa">💬 WhatsApp</button>
    <button class="btn ghost" data-act="saveOnly">Save</button>
    <button class="btn ghost" data-act="clearBill">Clear</button>
  </div>`;
  renderItemGrid(); renderCart(); renderSum();
}

function renderItemGrid() {
  const q = state.search.trim().toLowerCase();
  const items = DB.data.items.filter(i => (state.cat === "all" || i.category === state.cat) && (!q || i.name.toLowerCase().includes(q)));
  const today = ymd(new Date());
  $("#itemGrid").innerHTML = items.length
    ? items.map(i => `<button class="item ${cfgNow().trackStock && i.expiry && i.expiry < today ? "bad" : ""}" data-act="addItem" data-id="${i.id}"><span>${esc(i.name)}</span><small>${money(i.price)}</small></button>`).join("")
    : `<p class="muted">Koi item nahi mila. "${esc(cfgNow().itemsTab)}" tab mein item add karein.</p>`;
  const cats = [...new Set(DB.data.items.map(i => i.category).filter(Boolean))];
  $("#cats").innerHTML = cats.length
    ? ["all", ...cats].map(c => `<button class="chip ${state.cat === c ? "on" : ""}" data-act="cat" data-id="${esc(c)}">${c === "all" ? "Sab" : esc(c)}</button>`).join("")
    : "";
}

function renderCart() {
  const el = $("#cart");
  if (!state.cart.length) { el.innerHTML = `<p class="muted c">Abhi koi item nahi. Upar se item tap karein.</p>`; return; }
  el.innerHTML = state.cart.map((l, i) => `
    <div class="line">
      <div class="ln"><b>${esc(l.name)}</b><small>${money(l.price)}</small></div>
      <div class="qty"><button data-act="dec" data-i="${i}">−</button><span>${l.qty}</span><button data-act="inc" data-i="${i}">+</button></div>
      <div class="lt">${money(l.price * l.qty)}</div>
      <button class="x" data-act="rm" data-i="${i}">✕</button>
    </div>`).join("");
}

function renderSum() {
  const c = calc();
  const row = (a, b, cls) => `<div class="sum ${cls || ""}"><span>${a}</span><b>${b}</b></div>`;
  $("#sumBox").innerHTML =
    row("Subtotal", money(c.subtotal)) +
    (c.discount ? row("Discount", "- " + money(c.discount)) : "") +
    (c.service ? row("Service charge", money(c.service)) : "") +
    (c.tax ? row("Tax", money(c.tax)) : "") +
    row("Total", money(c.total), "big") +
    (c.due > 0 ? row("Baqaya (udhaar)", money(c.due), "due") : "");
}

function saveBill(after) {
  if (!state.cart.length) return toast("Pehle koi item add karein");
  const s = DB.data.settings, cfg = cfgNow(), dr = state.draft, c = calc();
  if (c.due > 0 && !(dr.name.trim() || dr.phone.trim())) return toast("Baqaya ke liye customer ka naam ya phone likhein");
  const d = DB.data;
  d.billCounter++;
  const bill = {
    id: DB.uid(), no: d.billCounter, date: new Date().toISOString(), type: s.type,
    customer: { name: dr.name.trim(), phone: dr.phone.trim() },
    extra: { ...dr.extra },
    lines: state.cart.map(l => ({ ...l })),
    ...c
  };
  if (cfg.trackStock) {
    bill.lines.forEach(l => {
      const it = d.items.find(x => x.id === l.id);
      if (it && it.stock !== "" && it.stock != null) it.stock = Math.max(0, +it.stock - l.qty);
    });
  }
  d.bills.unshift(bill);
  DB.save();
  state.cart = []; state.draft = null;
  renderMain();
  toast("Bill #" + bill.no + " save ho gaya");
  if (after === "print") printBill(bill);
  if (after === "wa") openWhatsApp(bill);
}

// ------------------------------------------------------------
// Tab 2: Items / Menu / Medicines
// ------------------------------------------------------------
function itemFlags(i) {
  if (!cfgNow().trackStock) return "";
  const out = [];
  const today = ymd(new Date()), soon = ymd(new Date(Date.now() + 30 * 864e5));
  if (i.expiry) {
    if (i.expiry < today) out.push(`<span class="tag red">Expired</span>`);
    else if (i.expiry <= soon) out.push(`<span class="tag amber">Expiry ${esc(i.expiry)}</span>`);
  }
  if (i.stock !== "" && i.stock != null) out.push(`<span class="tag ${+i.stock <= 5 ? "amber" : ""}">Stock ${esc(i.stock)}</span>`);
  return out.join(" ");
}

function pageItems() {
  const cfg = cfgNow();
  const ed = DB.data.items.find(i => i.id === state.editItemId) || null;
  const v = k => esc(ed ? (ed[k] ?? "") : "");
  $("#page").innerHTML = `
  <form id="itemForm" class="card">
    <h3>${ed ? "Item edit karein" : "Naya item"}</h3>
    <input name="name" placeholder="Naam *" required value="${v("name")}">
    <div class="row">
      <input name="price" type="number" step="any" min="0" placeholder="Price *" required value="${v("price")}">
      <input name="category" placeholder="Category" list="catList" value="${v("category")}">
    </div>
    <datalist id="catList">${[...new Set(DB.data.items.map(i => i.category).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
    ${cfg.trackStock ? `
      <div class="row"><input name="batch" placeholder="Batch no." value="${v("batch")}"><input name="expiry" type="date" value="${v("expiry")}"></div>
      <input name="stock" type="number" min="0" placeholder="Stock (quantity)" value="${v("stock")}">` : ""}
    <div class="row"><button class="btn">Save</button>${ed ? `<button type="button" class="btn ghost" data-act="cancelEdit">Cancel</button>` : ""}</div>
  </form>
  <input id="itemFilter" placeholder="🔍 List mein search" value="${esc(state.itemFilter)}">
  <div id="itemList"></div>`;
  renderItemList();
}

function renderItemList() {
  const q = state.itemFilter.trim().toLowerCase();
  const list = DB.data.items.filter(i => !q || i.name.toLowerCase().includes(q));
  $("#itemList").innerHTML = list.length ? list.map(i => `
    <div class="card irow">
      <div class="grow"><b>${esc(i.name)}</b> <small class="muted">${esc(i.category)}</small><div>${itemFlags(i)}</div></div>
      <b>${money(i.price)}</b>
      <button class="x" data-act="editItem" data-id="${i.id}">✏️</button>
      <button class="x" data-act="delItem" data-id="${i.id}">🗑️</button>
    </div>`).join("") : `<p class="muted c">Koi item nahi.</p>`;
}

// ------------------------------------------------------------
// Tab 3: Bills history + aaj ki sale
// ------------------------------------------------------------
function pageBills() {
  const d = DB.data, key = new Date().toDateString();
  const today = d.bills.filter(b => new Date(b.date).toDateString() === key);
  const sale = sum(today, b => b.total);
  const cash = sum(today, b => b.paid) + sum(d.payments.filter(p => new Date(p.date).toDateString() === key), p => p.amount);
  $("#page").innerHTML = `
  <section class="card stats">
    <div><small>Aaj ki sale</small><b>${money(sale)}</b></div>
    <div><small>Aaj ke bills</small><b>${today.length}</b></div>
    <div><small>Aaj cash mila</small><b>${money(cash)}</b></div>
  </section>
  <input id="billSearch" placeholder="🔍 Bill no / naam / phone" value="${esc(state.billSearch)}">
  <div id="billList"></div>`;
  renderBillList();
}

function renderBillList() {
  const q = state.billSearch.trim().toLowerCase();
  const list = DB.data.bills.filter(b => !q || String(b.no) === q || b.customer.name.toLowerCase().includes(q) || b.customer.phone.includes(q)).slice(0, 100);
  $("#billList").innerHTML = list.length ? list.map(b => `
    <button class="card brow" data-act="viewBill" data-id="${b.id}">
      <div class="grow"><b>#${b.no}</b> ${esc(b.customer.name)}<small class="muted">${fmtDate(b.date)}</small></div>
      <div class="r"><b>${money(b.total)}</b>${b.due > 0 ? `<small class="tag red">Baqaya ${money(b.due)}</small>` : ""}</div>
    </button>`).join("") : `<p class="muted c">Koi bill nahi mila.</p>`;
}

function showBill(id) {
  const b = DB.data.bills.find(x => x.id === id);
  if (!b) return;
  const line = (a, v, cls) => `<div class="sum ${cls || ""}"><span>${a}</span><b>${v}</b></div>`;
  const statusField = b.type === "mobile" ? `
    <label class="fl">Repair status
      <select data-st="${b.id}">${BUSINESS_TYPES.mobile.extraFields.find(f => f.key === "status").options.map(o => `<option ${o === (b.extra || {}).status ? "selected" : ""}>${o}</option>`).join("")}</select>
    </label>` : "";
  $("#modal").innerHTML = `
  <div class="overlay"><div class="sheet">
    <div class="between"><h3>Bill #${b.no}</h3><button class="x" data-act="closeModal">✕</button></div>
    <small class="muted">${fmtDate(b.date)}</small>
    ${(b.customer.name || b.customer.phone) ? `<p>👤 ${esc(b.customer.name)} ${esc(b.customer.phone)}</p>` : ""}
    ${extraPairs(b).filter(([k]) => k !== "Status").map(([k, v]) => `<div class="muted">${esc(k)}: ${esc(v)}</div>`).join("")}
    <div class="lines">${b.lines.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.price * l.qty))).join("")}</div>
    ${line("Total", money(b.total), "big")}
    ${line("Paid", money(b.paid))}
    ${b.due > 0 ? line("Baqaya", money(b.due), "due") : ""}
    ${statusField}
    <div class="row"><button class="btn" data-act="reprint" data-id="${b.id}">🖨️ Print</button><button class="btn ghost" data-act="waBill" data-id="${b.id}">💬 WhatsApp</button></div>
    <button class="btn danger" data-act="delBill" data-id="${b.id}">🗑️ Bill delete</button>
  </div></div>`;
}

// ------------------------------------------------------------
// Tab 4: Udhaar khata
// ------------------------------------------------------------
function custKey(c) {
  const p = String(c.phone || "").replace(/\D/g, "");
  return p || String(c.name || "").trim().toLowerCase();
}

function ledgerList() {
  const map = {};
  DB.data.bills.forEach(b => {
    const k = custKey(b.customer);
    if (!k) return;
    const m = map[k] || (map[k] = { key: k, name: "", phone: "", due: 0 });
    m.name = m.name || b.customer.name;
    m.phone = m.phone || b.customer.phone;
    m.due += b.due;
  });
  DB.data.payments.forEach(p => { if (map[p.key]) map[p.key].due -= p.amount; });
  return Object.values(map).map(m => ({ ...m, due: r2(m.due) })).filter(m => m.due > 0.009).sort((a, b) => b.due - a.due);
}

function pageLedger() {
  const list = ledgerList();
  $("#page").innerHTML = `
  <section class="card stats"><div><small>Total udhaar</small><b>${money(sum(list, m => m.due))}</b></div><div><small>Customers</small><b>${list.length}</b></div></section>
  ${list.length ? list.map(m => `
    <div class="card">
      <div class="between"><div><b>${esc(m.name || m.phone)}</b><br><small class="muted">${esc(m.phone)}</small></div><b class="red">${money(m.due)}</b></div>
      <div class="row">
        <button class="btn" data-act="receive" data-id="${esc(m.key)}">💵 Payment mili</button>
        <button class="btn ghost" data-act="remind" data-id="${esc(m.key)}">💬 Yaad-dahani</button>
      </div>
    </div>`).join("") : `<p class="muted c">Kisi ka udhaar baqi nahi. 👍</p>`}`;
}

// ------------------------------------------------------------
// Tab 5: Settings
// ------------------------------------------------------------
function pageSettings() {
  const s = DB.data.settings, cfg = cfgNow();
  const acc = Cloud.access(), days = acc.days || 0;
  const last = Cloud.lastSync();
  $("#page").innerHTML = `
  <form id="settingsForm" class="card">
    <h3>Dukaan ki maloomat</h3>
    <input name="shopName" placeholder="Dukaan ka naam" required value="${esc(s.shopName)}">
    <input name="address" placeholder="Address" value="${esc(s.address)}">
    <input name="phone" type="tel" placeholder="Phone" value="${esc(s.phone)}">
    <div class="row">
      <label class="fl">Tax %<input name="taxPercent" type="number" step="any" min="0" value="${esc(s.taxPercent)}"></label>
      ${cfg.serviceCharge ? `<label class="fl">Service charge %<input name="servicePercent" type="number" step="any" min="0" value="${esc(s.servicePercent)}"></label>` : ""}
    </div>
    <div class="row">
      <label class="fl">Paper size (printer ke hisaab se)<select name="paper">
        <option value="80" ${s.paper === "80" || !s.paper ? "selected" : ""}>Thermal 80mm (88mm wala roll)</option>
        <option value="58" ${s.paper === "58" ? "selected" : ""}>Thermal 58mm</option>
        <option value="A5" ${s.paper === "A5" ? "selected" : ""}>A5 (aadha A4)</option>
        <option value="A4" ${s.paper === "A4" ? "selected" : ""}>A4 (normal printer)</option></select></label>
      <div class="muted" style="font-size:12px;margin:-4px 0 8px">Print dialog mein "Margins: None/Default" aur "Scale: 100%" rakhein. Thermal printer ho to wohi printer chunein.</div>
      <label class="fl">Currency<input name="currency" value="${esc(s.currency)}"></label>
    </div>
    <label class="fl">Bill ke neeche likha text<input name="footer" value="${esc(s.footer)}"></label>
    <button class="btn">Save settings</button>
  </form>

  <section class="card">
    <h3>Logo</h3>
    ${s.logo ? `<img class="logoPrev" src="${s.logo}" alt="logo">` : `<p class="muted">Abhi logo nahi lagaya.</p>`}
    <div class="row">
      <label class="btn ghost filebtn">Logo chunein<input id="logoFile" type="file" accept="image/*" hidden></label>
      ${s.logo ? `<button class="btn ghost" data-act="rmLogo">Logo hatayein</button>` : ""}
    </div>
  </section>

  <section class="card">
    <h3>Backup</h3>
    <p class="muted">Data is phone/browser mein save hai. Hafte mein ek baar backup download kar ke WhatsApp ya Drive par rakh lein.</p>
    <div class="row">
      <button class="btn" data-act="backup">⬇️ Backup download</button>
      <label class="btn ghost filebtn">⬆️ Backup restore<input id="importFile" type="file" accept=".json,application/json" hidden></label>
    </div>
  </section>

  <section class="card">
    <h3>Cloud backup</h3>
    <p class="muted">Sync baqi: ${Cloud.pending()} &nbsp;|&nbsp; Aakhri sync: ${last ? fmtDate(last) : "abhi tak nahi"}</p>
    ${Cloud.settings.maintenance ? `<p class="muted">🛠️ Maintenance ki wajah se upload abhi ruka hua hai.</p>` : ""}
    <button class="btn" data-act="syncNow">🔄 Abhi sync karein</button>
  </section>

  <section class="card">
    <h3>Mera account</h3>
    ${(() => {
      const f = Cloud.shopFull || Cloud.shop || {};
      const row = (a, b) => `<div class="between acc"><span class="muted">${a}</span><b>${b}</b></div>`;
      return row("Login phone", esc(Cloud.loginPhone() || "-")) +
        row("Dukaan", esc(f.shop_name || s.shopName)) +
        row("Register", f.created_at ? new Date(f.created_at).toLocaleDateString("en-GB") : "-") +
        row("Subscription", acc.ok ? days + " din baqi" + (acc.expires ? " (" + new Date(acc.expires).toLocaleDateString("en-GB") + " tak)" : "") : "-") +
        row("Renew ke liye rabta", esc(OWNER_CONTACT));
    })()}
    <h4>Password badlein</h4>
    <form id="passForm">
      <input name="oldPw" type="password" placeholder="Purana password" required autocomplete="current-password">
      <input name="newPw" type="password" placeholder="Naya password (8+ harf, harf aur number dono)" required minlength="8" autocomplete="new-password">
      <label class="chk"><input type="checkbox" data-act="showPass"> Password dikhayen</label>
      <button class="btn">Password badlein</button>
    </form>
    <button class="btn ghost logoutBtn" data-act="logout">🚪 Logout</button>
  </section>

  <section class="card">
    <h3>Business type</h3>
    <p class="muted">Abhi: <b>${cfg.icon} ${cfg.label}</b></p>
    <div class="row">${Object.entries(BUSINESS_TYPES).filter(([k]) => k !== s.type).map(([k, v]) => `<button class="btn ghost" data-act="switchType" data-id="${k}">${v.icon} ${v.label}</button>`).join("")}</div>
  </section>`;
}

function handleLogo(file) {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const sc = Math.min(1, 240 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    DB.data.settings.logo = c.toDataURL("image/png");
    DB.save(); URL.revokeObjectURL(url); renderMain(); toast("Logo save ho gaya");
  };
  img.onerror = () => toast("Yeh image open nahi ho saki");
  img.src = url;
}

// ------------------------------------------------------------
// Click actions
// ------------------------------------------------------------
const ACT = {
  tab(b) { state.tab = b.dataset.id; renderMain(); },

  addItem(b) {
    const it = DB.data.items.find(x => x.id === b.dataset.id);
    if (!it) return;
    const ex = state.cart.find(l => l.id === it.id);
    const want = (ex ? ex.qty : 0) + 1;
    if (cfgNow().trackStock && it.stock !== "" && it.stock != null && want > +it.stock) toast("Stock kam hai (" + it.stock + " bacha)");
    if (it.expiry && it.expiry < ymd(new Date())) toast("Yeh item expire ho chuka hai!");
    if (ex) ex.qty++;
    else state.cart.push({ id: it.id, name: it.name, price: +it.price, qty: 1, batch: it.batch || "", expiry: it.expiry || "" });
    renderCart(); renderSum();
  },
  cat(b) { state.cat = b.dataset.id; renderItemGrid(); },
  customItem() {
    const name = (prompt("Item ka naam?") || "").trim();
    if (!name) return;
    const price = parseFloat(prompt("Price?"));
    if (!(price >= 0)) return toast("Price sahi likhein");
    state.cart.push({ id: "c" + DB.uid(), name, price, qty: 1, batch: "", expiry: "" });
    renderCart(); renderSum();
  },
  inc(b) { state.cart[+b.dataset.i].qty++; renderCart(); renderSum(); },
  dec(b) { const l = state.cart[+b.dataset.i]; if (--l.qty <= 0) state.cart.splice(+b.dataset.i, 1); renderCart(); renderSum(); },
  rm(b) { state.cart.splice(+b.dataset.i, 1); renderCart(); renderSum(); },
  clearBill() { if (!state.cart.length || confirm("Bill clear kar dein?")) { state.cart = []; state.draft = null; renderPage(); } },
  savePrint() { saveBill("print"); },
  saveWa() { saveBill("wa"); },
  saveOnly() { saveBill(); },

  editItem(b) { state.editItemId = b.dataset.id; pageItems(); scrollTo(0, 0); },
  cancelEdit() { state.editItemId = null; pageItems(); },
  delItem(b) {
    if (!confirm("Yeh item delete karein?")) return;
    DB.data.items = DB.data.items.filter(i => i.id !== b.dataset.id);
    DB.save(); renderItemList();
  },

  viewBill(b) { showBill(b.dataset.id); },
  closeModal() { $("#modal").innerHTML = ""; },
  reprint(b) { const x = DB.data.bills.find(y => y.id === b.dataset.id); if (x) printBill(x); },
  waBill(b) { const x = DB.data.bills.find(y => y.id === b.dataset.id); if (x) openWhatsApp(x); },
  delBill(b) {
    if (!confirm("Yeh bill hamesha ke liye delete ho jayega. Pakka?")) return;
    const x = DB.data.bills.find(y => y.id === b.dataset.id);
    if (x && BUSINESS_TYPES[x.type].trackStock) {
      x.lines.forEach(l => { const it = DB.data.items.find(i => i.id === l.id); if (it && it.stock !== "" && it.stock != null) it.stock = +it.stock + l.qty; });
    }
    DB.data.bills = DB.data.bills.filter(y => y.id !== b.dataset.id);
    DB.data.deletedBills.push(b.dataset.id);
    DB.save(); ACT.closeModal(); pageBills();
  },

  receive(b) {
    const m = ledgerList().find(x => x.key === b.dataset.id);
    if (!m) return;
    const amt = parseFloat(prompt("Kitni raqam mili? (baqaya " + m.due + ")", m.due));
    if (!(amt > 0)) return;
    DB.data.payments.push({ id: DB.uid(), key: m.key, amount: Math.min(amt, m.due), date: new Date().toISOString() });
    DB.save(); pageLedger(); toast("Payment likh li gayi");
  },
  remind(b) {
    const m = ledgerList().find(x => x.key === b.dataset.id);
    if (!m) return;
    const s = DB.data.settings;
    openWhatsAppText(waNumber(m.phone), `Assalam o Alaikum ${m.name || ""},\n${s.shopName} ka aap par ${money(m.due)} baqaya hai. Meherbani karke ada kar dein. Shukriya.`);
  },

  rmLogo() { DB.data.settings.logo = ""; DB.save(); renderMain(); },
  backup() { DB.exportBackup(); },
  switchType(b) {
    if (!confirm("Business type badalne se bill ki fields badal jayengi. Purane bills aur items mehfooz rahenge. Jari rakhein?")) return;
    DB.data.settings.type = b.dataset.id;
    DB.save(); state.cart = []; state.draft = null; state.cat = "all"; state.tab = "bill"; renderMain();
  },
  authMode(b) { state.authMode = b.dataset.id; renderAuth(); },
  async recheck() {
    if (Date.now() - (ACT._rc || 0) < 3000) return toast("Thora ruken...");
    ACT._rc = Date.now();
    toast("Check ho raha hai...");
    const ok = await Cloud.refreshShop();
    if (ok) await Cloud.prepareLocal();
    if (!ok) toast("Internet nahi mila, dobara koshish karein");
    render();
  },
  async syncNow() {
    toast("Sync ho raha hai...");
    if (Cloud.settings.maintenance) return toast("Server maintenance chal rahi hai, thori der baad try karein");
    if (Date.now() - Cloud.lastRun < Cloud.FORCE_GAP) return toast("Thora ruken, abhi sync hua hai");
    const ok = await Cloud.sync(true);
    toast(ok ? "Sync mukammal ✅" : "Sync nahi hua (internet check karein)");
    if (state.tab === "settings" && $("#page")) pageSettings();
  },
  async logout() {
    if (!confirm("Logout karein? Aap ka data mehfooz rehta hai.")) return;
    try { await Cloud.sync(true); } catch (e) { /* offline */ }
    if (Cloud.pending() > 0 && navigator.onLine !== false && !confirm("Kuch bills abhi cloud par upload nahi hue. Phir bhi logout karein? (Data is phone mein mehfooz rahega)")) return;
    await DB.flush();
    await Cloud.signOut();
    location.reload();
  }
};

const SUBMIT = {
  async loginForm(f) {
    const fd = new FormData(f), phone = Cloud.normPhone(fd.get("phone"));
    if (!Cloud.validPhone(phone)) return toast("Phone number sahi likhein");
    const wait = loginLocked();
    if (wait) return toast("Bohat zyada galat koshishein. " + wait + " second baad dobara try karein");
    busy(f, true);
    const r = await Cloud.signIn(phone, fd.get("password"));
    if (r.error) {
      busy(f, false);
      if (/invalid login/i.test(r.error.message || "")) loginFailed();
      return toast(Cloud.friendly(r.error));
    }
    loginOk();
    await startSession();
  },
  async registerForm(f) {
    const fd = new FormData(f), phone = Cloud.normPhone(fd.get("phone")), pw = String(fd.get("password") || "");
    if (!Cloud.validPhone(phone)) return toast("Phone number sahi likhein");
    if (!strongPw(pw)) return toast(PW_RULE);
    busy(f, true);
    const r = await Cloud.signUp({
      phone, password: pw, shopName: String(fd.get("shopName")).trim(),
      address: String(fd.get("address") || "").trim(), type: fd.get("type")
    });
    if (r.error) { busy(f, false); return toast(Cloud.friendly(r.error)); }
    if (!r.session) {
      return renderAuth("Account ban gaya, lekin login nahi ho saka. Supabase mein Authentication > Sign In / Providers > Email mein \"Confirm email\" band karna zaroori hai (README dekhein).");
    }
    await startSession();
  },
  async passForm(f) {
    const fd = new FormData(f), oldPw = String(fd.get("oldPw") || ""), newPw = String(fd.get("newPw") || "");
    if (!strongPw(newPw)) return toast(PW_RULE);
    if (newPw === oldPw) return toast("Naya password purane se alag rakhein");
    busy(f, true);
    const r = await Cloud.changePassword(oldPw, newPw);
    busy(f, false);
    if (r.error) return toast(/invalid login/i.test(r.error.message || "") ? "Purana password galat hai" : Cloud.friendly(r.error));
    f.reset();
    toast("Password badal gaya ✅");
  },
  itemForm(f) {
    const fd = new FormData(f);
    const it = {
      name: fd.get("name").trim(), price: +fd.get("price") || 0, category: (fd.get("category") || "").trim(),
      batch: fd.get("batch") || "", expiry: fd.get("expiry") || "", stock: fd.get("stock") ?? ""
    };
    if (state.editItemId) Object.assign(DB.data.items.find(i => i.id === state.editItemId), it);
    else DB.data.items.push({ id: DB.uid(), ...it });
    state.editItemId = null;
    DB.save(); pageItems(); toast("Item save ho gaya");
  },
  settingsForm(f) {
    const fd = new FormData(f), s = DB.data.settings;
    s.shopName = fd.get("shopName").trim(); s.address = fd.get("address").trim(); s.phone = fd.get("phone").trim();
    s.taxPercent = +fd.get("taxPercent") || 0;
    if (fd.get("servicePercent") !== null) s.servicePercent = +fd.get("servicePercent") || 0;
    s.paper = fd.get("paper"); s.currency = fd.get("currency").trim() || "Rs"; s.footer = fd.get("footer");
    DB.save(); renderMain(); toast("Settings save ho gayin");
  }
};

// ------------------------------------------------------------
// Event listeners
// ------------------------------------------------------------
function bindEvents() {
  const app = $("#app");

  app.addEventListener("click", e => {
    if (e.target.classList.contains("overlay")) return ACT.closeModal();
    const b = e.target.closest("[data-act]");
    if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b);
  });

  app.addEventListener("input", e => {
    const t = e.target;
    if (t.dataset.d) { state.draft[t.dataset.d] = t.value; if (t.dataset.d === "discount" || t.dataset.d === "paid") renderSum(); }
    else if (t.dataset.x) state.draft.extra[t.dataset.x] = t.value;
    else if (t.dataset.st) {
      const b = DB.data.bills.find(x => x.id === t.dataset.st);
      if (b) { b.extra = b.extra || {}; b.extra.status = t.value; b.synced = false; DB.save(); toast("Status: " + t.value); }
    }
    else if (t.id === "itemSearch") { state.search = t.value; clearTimeout(bindEvents.st); bindEvents.st = setTimeout(() => { if ($("#itemGrid")) renderItemGrid(); }, 120); }
    else if (t.id === "itemFilter") { state.itemFilter = t.value; renderItemList(); }
    else if (t.id === "billSearch") { state.billSearch = t.value; renderBillList(); }
  });

  app.addEventListener("submit", e => {
    e.preventDefault();
    const h = SUBMIT[e.target.id];
    if (h) h(e.target);
  });

  app.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset && t.dataset.act === "showPass") {
      const pw = t.closest("form").querySelector("[name=password]");
      pw.type = t.checked ? "text" : "password";
    }
    if (t.id === "logoFile" && t.files[0]) handleLogo(t.files[0]);
    if (t.id === "importFile" && t.files[0]) {
      if (!confirm("Restore karne se maujooda data badal jayega. Jari rakhein?")) { t.value = ""; return; }
      DB.importBackup(t.files[0], ok => { if (ok) { state.cart = []; state.draft = null; render(); toast("Backup restore ho gaya"); } else toast("Backup file sahi nahi hai"); });
    }
  });
}

// ------------------------------------------------------------
boot();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}