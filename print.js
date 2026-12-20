// ============================================================
// print.js  -  receipt banana, print karna, WhatsApp par bhejna
// ============================================================

// Bill ki extra fields (table, IMEI, doctor...) ko [label, value] list mein
function extraPairs(b) {
  const cfg = BUSINESS_TYPES[b.type] || BUSINESS_TYPES.restaurant;
  const out = [];
  cfg.extraFields.forEach(f => {
    let v = (b.extra || {})[f.key];
    if (v === undefined || v === "") return;
    if (f.key === "warranty") v = v + " din";
    out.push([f.label, v]);
  });
  return out;
}

// Kagaz ke size: page = printer ko batata hai, body = receipt ki chorai
const PAPERS = {
  "58": { page: "58mm auto", sheet: "58mm", body: "50mm", font: "11px", margin: "2mm" },
  "80": { page: "80mm auto", sheet: "80mm", body: "72mm", font: "12px", margin: "2mm" },
  "A5": { page: "A5", sheet: "148mm", body: "130mm", font: "13px", margin: "8mm" },
  "A4": { page: "A4", sheet: "210mm", body: "185mm", font: "14px", margin: "10mm" }
};

function receiptHTML(b) {
  const s = DB.data.settings;
  const p = PAPERS[s.paper] ? s.paper : "80";
  const P = PAPERS[p];
  const width = P.body, fs = P.font;
  const m = n => money(n);

  const rows = b.lines.map(l => `
    <tr>
      <td>${esc(l.name)}${(l.batch || l.expiry) ? `<div class="s">${l.batch ? "Batch: " + esc(l.batch) + " " : ""}${l.expiry ? "Exp: " + esc(l.expiry) : ""}</div>` : ""}</td>
      <td class="r">${l.qty}x${m(l.price)}</td>
      <td class="r">${m(l.price * l.qty)}</td>
    </tr>`).join("");

  const line = (label, val, cls) => `<div class="t ${cls || ""}"><span>${label}</span><span>${val}</span></div>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bill ${b.no}</title>
<style>
@page{size:${P.page};margin:${P.margin}}
html{width:${P.sheet}}
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;font-size:${fs};width:${width};margin:0 auto;color:#000}
.c{text-align:center}.r{text-align:right;white-space:nowrap}.s{font-size:0.85em;color:#333}
table{width:100%;border-collapse:collapse}td{padding:2px 0;vertical-align:top}
hr{border:0;border-top:1px dashed #000;margin:5px 0}
.t{display:flex;justify-content:space-between}.b{font-weight:bold;font-size:1.15em}
img{max-width:60%;max-height:70px}
</style></head><body>
<div class="c">
  ${s.logo ? `<img src="${s.logo}"><br>` : ""}
  <b style="font-size:1.3em">${esc(s.shopName)}</b><br>
  ${esc(s.address)}${s.address ? "<br>" : ""}
  ${s.phone ? "Tel: " + esc(s.phone) : ""}
</div>
<hr>
${line("Bill #" + b.no, fmtDate(b.date))}
${(b.customer.name || b.customer.phone) ? `<div>Customer: ${esc(b.customer.name)} ${esc(b.customer.phone)}</div>` : ""}
${extraPairs(b).map(([k, v]) => `<div>${esc(k)}: ${esc(v)}</div>`).join("")}
<hr>
<table>${rows}</table>
<hr>
${line("Subtotal", m(b.subtotal))}
${b.discount ? line("Discount", "- " + m(b.discount)) : ""}
${b.service ? line("Service charge", m(b.service)) : ""}
${b.tax ? line("Tax", m(b.tax)) : ""}
${line("TOTAL", m(b.total), "b")}
${b.paid !== b.total ? line("Paid", m(b.paid)) : ""}
${b.due > 0 ? line("Baqaya", m(b.due), "b") : ""}
<hr>
<div class="c">${esc(s.footer || "")}</div>
</body></html>`;
}

// Hidden iframe se print (popup block nahi hota)
function printHTML(html) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write(html);
  d.close();
  setTimeout(() => {
    try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { alert("Print nahi ho saka"); }
  }, 350);
  setTimeout(() => f.remove(), 60000);
}

function printBill(b) {
  printHTML(receiptHTML(b));
}

// ---------- WhatsApp ----------
function waNumber(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "92" + d.slice(1); // Pakistan
  return d;
}

function whatsappText(b) {
  const s = DB.data.settings;
  let t = `*${s.shopName}*\n`;
  if (s.address) t += s.address + "\n";
  if (s.phone) t += "Tel: " + s.phone + "\n";
  t += `\nBill #${b.no}  |  ${fmtDate(b.date)}\n`;
  extraPairs(b).forEach(([k, v]) => { t += `${k}: ${v}\n`; });
  t += "\n";
  b.lines.forEach(l => { t += `${l.name}  ${l.qty} x ${money(l.price)} = ${money(l.price * l.qty)}\n`; });
  t += `\n*Total: ${money(b.total)}*\n`;
  if (b.discount) t += `Discount: ${money(b.discount)}\n`;
  if (b.due > 0) t += `Paid: ${money(b.paid)}\n*Baqaya: ${money(b.due)}*\n`;
  if (s.footer) t += "\n" + s.footer;
  return t;
}

function openWhatsApp(b) {
  const n = waNumber(b.customer.phone);
  openWhatsAppText(n, whatsappText(b));
}

function openWhatsAppText(number, text) {
  const base = number ? "https://wa.me/" + number : "https://wa.me/";
  window.open(base + "?text=" + encodeURIComponent(text), "_blank");
}