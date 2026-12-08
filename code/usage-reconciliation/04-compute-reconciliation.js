// Reconciliation core: daily supplier report -> overweight and service credit lines for the customer's draft invoice.
// Pure functions (no I/O) so they can be tested offline. Plain calendar maths, timezone independent.

function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.replace(/^﻿/, '').trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

function padSupplier(s) {
  s = String(s ?? '').trim();
  const m = s.match(/^(\d+)\.(\d+)([A-Za-z]?)$/);
  return m ? `${m[1]}.${m[2].padEnd(3, '0')}${m[3].toUpperCase()}` : s;
}
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) ? n : 0; };
const normName = (s) => String(s ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
function ymd(d) { return d.toISOString().slice(0, 10); }
function parseReportDate(s) { const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (!m) return null; let y = +m[3]; if (y < 100) y += 2000; return `${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`; }
function shiftDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return ymd(new Date(Date.UTC(y, m - 1, d + n))); }

const WASTE_CODE = (desc) => {
  const d = String(desc || '').toLowerCase();
  if (d.includes('general')) return 'GW';
  if (d.includes('cardboard') || d.includes('paper')) return 'CB';
  if (d.includes('comingle') || d.includes('commingle')) return 'CM';
  if (d.includes('organic')) return 'OR';
  if (d.includes('dry mixed')) return 'DD';
  return String(desc || '').trim().toUpperCase();
};
function contLitres(ct) {
  const s = String(ct || '').trim().toLowerCase().replace(/\s+/g, '');
  let m = s.match(/^([\d.]+)l$/); if (m) return Math.round(parseFloat(m[1]));
  m = s.match(/^([\d.]+)m3$/); if (m) return Math.round(parseFloat(m[1]) * 1000);
  return null;
}
function binLitres(b) { const n = parseFloat(String(b ?? '').replace(/l$/i, '')); if (!Number.isFinite(n)) return null; return n < 20 ? Math.round(n * 1000) : Math.round(n); }
// Which master data service a report row belongs to. A supplier waste name set on the service wins.
// Without one, a 'Dry Mixed' booking can match the general waste bin of the same size (its overweight waits for confirmation).
function bookingServices(cands, desc, cont) {
  const name = String(desc || '').trim().toLowerCase(), L = contLitres(cont), waste = WASTE_CODE(desc);
  const named = cands.filter((x) => x.supplierName && x.supplierName === name && (x.litres === null || L === null || x.litres === L));
  if (named.length) return { waste: named[0].waste, c: named, alias: false };
  let c = cands.filter((x) => x.waste === waste);
  if (!c.length && waste === 'DD' && L !== null) { const gw = cands.filter((x) => x.waste === 'GW' && x.litres === L); if (gw.length === 1) return { waste: 'GW', c: gw, alias: true }; }
  if (c.length > 1) { const byBin = c.filter((x) => x.litres === L); if (byBin.length) c = byBin; }
  return { waste, c, alias: false };
}
function fmtDMY(iso) { const [y, m, d] = iso.split('-').map(Number); return `${d}/${m}/${y}`; }
function fmtDMYshort(iso) { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; }
// every date a line description might carry: 16/7/2026, 16/07/26, 2026-07-16
function datesInText(t) {
  const out = new Set(); const s = String(t || '');
  for (const m of s.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/g)) { let y = +m[3]; if (y < 100) y += 2000; out.add(`${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`); }
  for (const m of s.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) out.add(`${m[1]}-${m[2]}-${m[3]}`);
  return out;
}

const STOP = new Set(['the', 'pty', 'ltd', 'and', 'co', 'living', 'demo', 'waste', 'vic', 'act', 'qld', 'nsw']);
const toks = (x) => [...new Set((String(x ?? '').toLowerCase().replace(/&/g, ' and ').match(/[a-z0-9]+/g) || []).filter((t) => !STOP.has(t)))];
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
const tokEq = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.8);
function nameSim(a, b) { const A = toks(a), B = toks(b); if (!A.length || !B.length) return 0; return A.filter((t) => B.some((u) => tokEq(t, u))).length / Math.min(A.length, B.length); }

// ---- strict writer (style = 'strict') ----
// New lines use the same wording as the existing overweight lines ('Overweight' + service date).
// Each new line is placed after the service line of its date. Xero moves a line sent without a LineItemID
// to the top, so every line is sent without one, in the final order. Service credits are listed, not written.
// A draft that was saved after the system created it is never touched.
// If that cannot be proved, nothing is written.
const TOUCH_GRACE_MS = 120000;
// a time stamp counts only when it states its time zone; otherwise it is treated as unknown (fail closed)
const hasTz = (s) => /[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}(:?\d{2})?)$/i.test(String(s || '').trim());
function strictTs(s) { if (!hasTz(s)) return null; const t = Date.parse(String(s).trim()); return Number.isFinite(t) ? t : null; }
function xeroUpdatedMs(inv) {
  const m = String((inv && inv.UpdatedDateUTC) || '').match(/Date\((\d+)/);
  if (m) return Number(m[1]);
  return strictTs(inv && inv.UpdatedDateUTCString);
}
const descOf = (l) => String((l && l.Description) || '');
const isOwOrCreditLine = (l, itemOverweight = '4730') => String((l && l.ItemCode) || '') === itemOverweight || /overweight/i.test(descOf(l)) || /^service credit/i.test(descOf(l));
// current = the draft's lines (as Xero returned them), news = [{ date, line }]; returns the final order as [{ k: existing line } | { n: new line }]
function finalOrder(current, news, itemOverweight = '4730') {
  const work = (current || []).map((l) => ({ k: l }));
  for (const nw of news) {
    const tag = `Service Date: ${nw.date}`;
    const svc = []; work.forEach((w, i) => { if (w.k && !isOwOrCreditLine(w.k, itemOverweight) && descOf(w.k).includes(tag)) svc.push(i); });
    const gw = svc.filter((i) => descOf(work[i].k).includes('General Waste'));
    const at = gw.length ? gw[0] : (svc.length ? svc[0] : null);
    if (at === null) { work.push({ n: nw }); continue; }
    let pos = at + 1;
    while (pos < work.length && work[pos].n) pos++;
    work.splice(pos, 0, { n: nw });
  }
  return work;
}
const keptLineBody = (l) => {
  const o = { ItemCode: l.ItemCode, Description: l.Description, Quantity: l.Quantity, UnitAmount: l.UnitAmount, TaxType: l.TaxType };
  if (l.AccountCode) o.AccountCode = l.AccountCode;
  if (l.DiscountRate) o.DiscountRate = l.DiscountRate;
  if (l.DiscountAmount) o.DiscountAmount = l.DiscountAmount;
  if (Array.isArray(l.Tracking) && l.Tracking.length) o.Tracking = l.Tracking.filter(Boolean).map((t) => ({ Name: t.Name, Option: t.Option }));
  return o;
};

function reconcile({ rows, customers, nameUniverse = null, services, invoices, rangeStart, rangeEnd, asOf, lookbackDays = 3, itemOverweight = '4730', itemCredit = '5001', ledgerRows = [], runEvent = null, style = 'engine', applyCredits = false, guardTouched = true, carryOver = false, requireHistory = false }) {
  const custById = new Map(customers.map((c) => [c.CustomerID, c]));
  // service index by padded supplier number
  const svcBySup = new Map();
  for (const s of services) {
    if (!custById.has(s.CustomerID)) continue;
    const a = s.Attributes || {};
    const rec = { CustomerID: s.CustomerID, ServiceID: s.ServiceID, sup: padSupplier(s.SupplierCustomerNumber), waste: String(a.WasteType || '').toUpperCase(), litres: binLitres(a.BinSize),
      allowance: a.WeightAllowance === undefined || a.WeightAllowance === null || a.WeightAllowance === '' ? null : num(a.WeightAllowance),
      rate: a.OverweightRate === undefined || a.OverweightRate === null || a.OverweightRate === '' ? null : num(a.OverweightRate), price: typeof s.SalePerBin === 'number' ? s.SalePerBin : null,
      itemCode: String(a.ItemCode || '').trim(), supplierName: String(a.SupplierWasteName || '').trim().toLowerCase() };
    if (rec.allowance !== null && !(Number.isFinite(rec.allowance) && rec.allowance > 0)) rec.allowance = null;      // zero, negative or text allowances would charge the full weight
    if (rec.rate !== null && !(Number.isFinite(rec.rate) && rec.rate > 0)) rec.rate = null;
    if (!rec.sup) continue;
    if (!svcBySup.has(rec.sup)) svcBySup.set(rec.sup, []);
    svcBySup.get(rec.sup).push(rec);
  }
  // the customer's fuel levy percentage, used to cover overweight in the draft's levy line
  const levyPctByCust = new Map();
  for (const s of [...services].sort((a, b) => (parseInt(String(a.ServiceID).replace(/\D/g, ''), 10) || 0) - (parseInt(String(b.ServiceID).replace(/\D/g, ''), 10) || 0))) {
    const v = Number(String((s.Attributes || {}).FuelLevy ?? '').trim().replace('%', ''));
    if (Number.isFinite(v) && v > 0 && !levyPctByCust.has(s.CustomerID)) levyPctByCust.set(s.CustomerID, v <= 1 ? v * 100 : v);
  }
  const strict = style === 'strict';
  const windowLow = shiftDays(rangeStart, -lookbackDays);
  // The report day itself is not finished when the report arrives, and a draft is written once,
  // so only earlier days are used.
  const lastDay = strict ? shiftDays(asOf, -1) : asOf;
  const high = lastDay < rangeEnd ? lastDay : rangeEnd;
  const stats = { reportRows: rows.length, inScope: 0, statusSkipped: 0, outOfWindow: 0, unknownSupplier: {}, noService: [], ambiguous: [], noAllowanceOrRate: [], reportDayRows: 0 };
  // a renamed or missing report column is reported instead of reading as 'no events'
  const REQUIRED_COLUMNS = ['Date', 'Customer Number', 'Name', 'Waste Type Description', 'Cont. Type', 'Qty Sch.', 'Qty. Serviced', 'Weight', 'Status-Booking'];
  stats.reportColumnsMissing = rows.length ? REQUIRED_COLUMNS.filter((k) => !(k in rows[0])) : [];
  const ow = new Map(), cr = new Map();   // key -> event
  const owSeen = new Set(), owRepeats = [];   // identical overweight rows are counted once, the repeats are listed
  const crServed = new Map();             // customer|date|item -> bins really serviced that day
  for (const r of rows) {
    const date = parseReportDate(r['Date']); if (!date) continue;
    if (String(r['Cont. Type'] || '').trim().toUpperCase() === 'CREDIT') continue;      // a supplier credit note, not a service
    if (strict && date === asOf && date >= rangeStart && date <= rangeEnd) stats.reportDayRows++;
    if (date < windowLow || date > high) { stats.outOfWindow++; continue; }
    if (!['I', 'C', 'F'].includes(String(r['Status-Booking']).trim())) { stats.statusSkipped++; continue; }
    stats.inScope++;
    const sup = padSupplier(r['Customer Number']);
    const cands = svcBySup.get(sup);
    if (!cands) { const k = `${sup} ${r['Name']}`; stats.unknownSupplier[k] = (stats.unknownSupplier[k] || 0) + 1; continue; }
    const hit = bookingServices(cands, r['Waste Type Description'], r['Cont. Type']);
    const waste = hit.waste, c = hit.c;
    if (c.length === 0) { stats.noService.push({ sup, name: r['Name'], date, waste: r['Waste Type Description'] }); continue; }
    if (c.length > 1 && new Set(c.map((x) => `${x.allowance}|${x.rate}|${x.price}`)).size > 1) { stats.ambiguous.push({ sup, name: r['Name'], date, waste, cont: r['Cont. Type'] }); continue; }
    const svc = c[0];
    const cust = custById.get(svc.CustomerID);
    if (nameSim(r['Name'], cust.SiteName) < 0.5) { stats.nameMismatch = stats.nameMismatch || {}; const k = `${sup}: report '${String(r['Name']).replace(/^demo\s*waste(\s*services)?\s*-?\s*/i, '')}' vs master ${svc.CustomerID} '${cust.SiteName}'`; stats.nameMismatch[k] = (stats.nameMismatch[k] || 0) + 1; continue; }
    const served = num(r['Qty. Serviced']), sched = num(r['Qty Sch.']), weight = num(r['Weight']);
    // overweight: weight recorded by the supplier minus the contracted allowance x bins serviced
    // A booking with a weight but no bin serviced would be charged at its full weight: shown for review, never charged.
    if (weight > 0 && !(served > 0)) (stats.weightWithoutBins = stats.weightWithoutBins || []).push({ CustomerID: svc.CustomerID, date, waste, weight });
    else if (weight > 0) {
      if (svc.allowance === null || svc.rate === null) stats.noAllowanceOrRate.push({ CustomerID: svc.CustomerID, date, waste, weight, served });
      else {
        const kg = weight - served * svc.allowance;
        if (kg > 0 && svc.rate > 0) {
          // an identical repeat of a booking is counted once and never charged twice; the repeat is listed
          const dupKey = `${sup}|${date}|${waste}|${contLitres(r['Cont. Type'])}|${served}|${weight}`;
          if (owSeen.has(dupKey)) owRepeats.push({ CustomerID: svc.CustomerID, date, kg: round2(kg) });
          else {
            owSeen.add(dupKey);
            const k = `${svc.CustomerID}|${date}|${svc.rate}`;
            const e = ow.get(k) || { type: 'OVERWEIGHT', CustomerID: svc.CustomerID, date, rate: svc.rate, kg: 0, bins: 0, rows: 0, waste: new Set() };
            e.kg += kg; e.bins += served; e.rows++; e.waste.add(svc.waste); if (hit.alias) e.needsOk = true; ow.set(k, e);
          }
        }
      }
    }
    { const sk = `${svc.CustomerID}|${svc.itemCode}|${date}`; crServed.set(sk, (crServed.get(sk) || 0) + served); }
    // service credit: fewer bins serviced than scheduled -> credit the customer's contracted price per bin
    if (sched > served && svc.price !== null) {
      const k = `${svc.CustomerID}|${date}|${svc.waste}|${svc.price}`;
      const e = cr.get(k) || { type: 'CREDIT', CustomerID: svc.CustomerID, date, waste: svc.waste, price: svc.price, itemCode: svc.itemCode, missed: 0, rows: 0 };
      e.missed += sched - served; e.rows++; cr.set(k, e);
    }
  }
  // ledger: what is already on any recent invoice for that customer (system lines or hand-typed ones)
  const byContactId = new Map(), byName = new Map(), nameOwners = new Map(), contactOwners = new Map();
  for (const c of (nameUniverse || customers)) { if (c.XeroContactID) { const ck = String(c.XeroContactID); if (!contactOwners.has(ck)) contactOwners.set(ck, []); contactOwners.get(ck).push(c.CustomerID); } const nk = normName(c.SiteName); if (!nameOwners.has(nk)) nameOwners.set(nk, []); nameOwners.get(nk).push(c.CustomerID); }
  // a Xero contact id carried by two customers decides nothing
  for (const [ck, ids] of contactOwners) if (ids.length === 1) byContactId.set(ck, ids[0]);
  // a site name counts only when exactly one customer carries it
  for (const [nk, ids] of nameOwners) if (ids.length === 1) byName.set(nk, ids[0]);
  const sameName = (name) => { const ids = nameOwners.get(normName(name)) || []; return ids.length > 1 ? ids : null; };
  // customer|date of overweight lines on invoices that cannot be tied to one customer: never counted as applied
  const uncertainOw = new Set();
  // customers with an undated overweight line on such an invoice: all their overweight events are held
  const uncertainAll = new Set();
  const owOn = new Map(), runOwOn = new Map();   // customer|date -> kg already on the invoices / on this run's own drafts
  // An invoice belongs to a customer by (1) the invoice ledger, (2) its Reference, (3) the Xero contact,
  // (4) the contact name. A hand-moved contact cannot hide an invoice from this check.
  const ledgerInv = new Map(); for (const r of ledgerRows || []) if (r && r.XeroInvoiceNumber && r.CustomerID) ledgerInv.set(r.XeroInvoiceNumber, r.CustomerID);
  const createdMs = new Map();   // invoice number -> when the system created it (earliest ledger row)
  for (const r of ledgerRows || []) if (r && r.XeroInvoiceNumber && r.CreatedDate) { const t = strictTs(r.CreatedDate); if (t !== null && (!createdMs.has(r.XeroInvoiceNumber) || t < createdMs.get(r.XeroInvoiceNumber))) createdMs.set(r.XeroInvoiceNumber, t); }
  // a reference naming any active customer is a strong key, also in a scoped run
  const universeIds = new Set((nameUniverse || customers).map((c) => c.CustomerID));
  const refId = (x) => { const m = String(x || '').trim().toUpperCase().match(/^(ID\d+)R?$/); return m && universeIds.has(m[1]) ? m[1] : null; };
  const custOfInvoice = (inv) => ledgerInv.get(inv.InvoiceNumber) || refId(inv.Reference) || (inv.Contact && byContactId.get(inv.Contact.ContactID)) || (inv.Contact && byName.get(normName(inv.Contact.Name))) || null;
  const applied = { OW: new Set(), CR: new Set() };
  const owHistory = new Set();   // customers already billed overweight on earlier invoices
  const owStyle = new Map();     // customer -> how their overweight lines are usually worded ('Overweight (n Bins)' or 'Overweight')
  const drafts = new Map();
  const billedQty = new Map();   // customer|item|service date -> quantity billed on any invoice (service lines only)
  const runRows = runEvent ? (ledgerRows || []).filter((r) => r && r.SourceEventID === runEvent) : [];
  const runInvNums = new Set(runRows.map((r) => r.XeroInvoiceNumber));
  const useLedger = runRows.length > 0;
  const invByNumber = new Map(invoices.filter(Boolean).map((i) => [i.InvoiceNumber, i]));
  const notDraft = new Map();    // customer -> invoice of this run that is no longer a draft
  if (useLedger) for (const r of runRows) {
    const inv = invByNumber.get(r.XeroInvoiceNumber); if (!inv) continue;
    const st = String(inv.Status || '').toUpperCase();
    if (st === 'DRAFT') { if (!drafts.has(r.CustomerID)) drafts.set(r.CustomerID, []); if (!drafts.get(r.CustomerID).includes(inv)) drafts.get(r.CustomerID).push(inv); }      // a ledger row inserted twice must not look like two drafts
    else if (st !== 'DELETED' && st !== 'VOIDED') notDraft.set(r.CustomerID, inv);
  }
  for (const inv of invoices) {
    if (!inv) continue;
    const st = String(inv.Status || '').toUpperCase(); if (st === 'DELETED' || st === 'VOIDED') continue;
    const cid = custOfInvoice(inv);
    if (!cid) {   // no strong key: these lines may belong to another site with the same name, so none counts as applied
      const sharers = (inv.Contact && sameName(inv.Contact.Name)) || customers.map((c) => c.CustomerID);
      if (sharers) for (const l of (Array.isArray(inv.LineItems) ? inv.LineItems : [])) {
        if (!l || typeof l !== 'object') continue;
        if (String(l.ItemCode || '').trim() === itemOverweight || /overweight/i.test(String(l.Description || ''))) { const dl = [...datesInText(l.Description)]; for (const sid of sharers) { if (!dl.length) uncertainAll.add(sid); for (const d of dl) uncertainOw.add(`${sid}|${d}`); } }
      }
      continue;
    }
    for (const l of (Array.isArray(inv.LineItems) ? inv.LineItems : [])) {
      if (!l || typeof l !== 'object') continue;
      const code = String(l.ItemCode || '').trim(), desc = String(l.Description || '');
      const isOw = code === itemOverweight || /overweight/i.test(desc), isCr = code === itemCredit || /service credit/i.test(desc);
      if (!isOw && !isCr) {
        const sd = desc.match(/Service Date:\s*(\d{4}-\d{2}-\d{2})/);
        if (sd && code && code !== '4750' && Number(l.UnitAmount) > 0 && Number(l.Quantity) > 0) { const bk = `${cid}|${code}|${sd[1]}`; billedQty.set(bk, (billedQty.get(bk) || 0) + Number(l.Quantity)); }
        continue;
      }
      for (const d of datesInText(desc)) applied[isOw ? 'OW' : 'CR'].add(`${cid}|${d}`);
      if (isOw) {   // kg already on the invoice for that day, compared later with the latest report
        const sd = desc.match(/Service Date:\s*(\d{4}-\d{2}-\d{2})/), od = sd ? sd[1] : [...datesInText(desc)][0];
        if (od) { const ok = `${cid}|${od}`, q = Number(l.Quantity) || 0; owOn.set(ok, (owOn.get(ok) || 0) + q); if (runInvNums.has(inv.InvoiceNumber)) runOwOn.set(ok, (runOwOn.get(ok) || 0) + q); }
      }
      if (isOw && !(runInvNums && runInvNums.has(inv.InvoiceNumber))) {
        owHistory.add(cid);
        if (/service date:/i.test(desc)) { const w = owStyle.get(cid) || { bins: 0, plain: 0 }; if (/overweight\s*\(\s*\d+\s*bins?\s*\)/i.test(desc)) w.bins++; else w.plain++; owStyle.set(cid, w); }
      }
    }
    const idate = String(inv.DateString || '').slice(0, 10);
    // the strict writer edits only the drafts that the ledger names for this run
    if (!strict && !useLedger && st === 'DRAFT' && idate >= rangeStart && idate <= rangeEnd) { if (!drafts.has(cid)) drafts.set(cid, []); drafts.get(cid).push(inv); }
  }
  // A service credit is due only for bins that were billed beyond what was serviced that day
  // (found on the customer's invoices by item code and service date).
  stats.creditsNotDue = []; stats.creditsUnverifiable = [];
  for (const [k, e] of [...cr]) {
    if (!e.itemCode) { stats.creditsUnverifiable.push({ CustomerID: e.CustomerID, date: e.date, waste: e.waste }); cr.delete(k); continue; }
    const served = crServed.get(`${e.CustomerID}|${e.itemCode}|${e.date}`) || 0;
    const billed = billedQty.get(`${e.CustomerID}|${e.itemCode}|${e.date}`) || 0;
    const due = Math.min(e.missed, billed - served);
    if (due > 0) e.missed = due; else { stats.creditsNotDue.push({ CustomerID: e.CustomerID, date: e.date, waste: e.waste, scheduled: e.missed + served, served, billed }); cr.delete(k); }
  }
  const events = [...ow.values(), ...cr.values()].sort((a, b) => a.CustomerID.localeCompare(b.CustomerID) || a.date.localeCompare(b.date));
  const already = [], pending = new Map(), uncertainEv = [];
  for (const e of events) {
    if (applied[e.type === 'OVERWEIGHT' ? 'OW' : 'CR'].has(`${e.CustomerID}|${e.date}`)) { already.push(e); continue; }
    if (e.type === 'OVERWEIGHT' && (uncertainAll.has(e.CustomerID) || uncertainOw.has(`${e.CustomerID}|${e.date}`))) { uncertainEv.push(e); continue; }
    if (!pending.has(e.CustomerID)) pending.set(e.CustomerID, []);
    pending.get(e.CustomerID).push(e);
  }
  const updates = [], review = [], creditsHeld = [];
  // a date that cannot be read is reported, never silently dropped
  const undated = rows.filter((r) => String(r['Customer Number'] || '').trim() && String(r['Date'] || '').trim() && !parseReportDate(r['Date']));
  const undatedWeighed = undated.filter((r) => num(r['Weight']) > 0).length;
  if (strict && !stats.reportColumnsMissing.length && (undatedWeighed || undated.length > Math.max(3, rows.length * 0.05))) review.push({ CustomerID: '(all)', code: 'REPORT_DATES_UNREADABLE', detail: `${undated.length} ${undated.length === 1 ? 'row of the supplier report has' : 'rows of the supplier report have'} a date that is not day/month/year (first one: '${String(undated[0]['Date']).slice(0, 20).replace(/-/g, ' - ')}'), ${undatedWeighed} of them with a weight: check the overweight of those bookings by hand` });
  if (strict && stats.reportColumnsMissing.length) review.push({ CustomerID: '(all)', code: 'REPORT_COLUMNS_MISSING', detail: `the supplier report has no column ${stats.reportColumnsMissing.map((k) => `'${k}'`).join(', ')} - the weights / bookings cannot be read, so NO overweight was worked out from this report: ask the supplier what changed in the report` });
  // Control total: every overweight event ends written, already on an invoice, or listed with a reason.
  const disposed = new Set(), wrote = new Set();      // the event objects themselves, so two events of one customer on one date are never mixed up
  const listed = (list) => { for (const e of list || []) disposed.add(e); return true; };
  const waiting = new Set(), evOfUpdate = new Map();      // waiting = events whose draft invoices do not exist yet; evOfUpdate = update -> its events
  const evLine = (e) => (e.type === 'OVERWEIGHT' ? `${e.date} ${Math.round(e.kg * 100) / 100} kg` : `${e.date} credit`);
  const evTxt = (list) => { const ow = (list || []).filter((e) => e && e.type === 'OVERWEIGHT'); return ow.length ? ` [events: ${ow.map(evLine).join(', ')}]` : ''; };      // every listing names its events: 'listed' must mean 'visible'
  // an event that could belong to several same-name sites is listed, never written
  const uncByCust = new Map(); for (const e of uncertainEv) { if (!uncByCust.has(e.CustomerID)) uncByCust.set(e.CustomerID, []); uncByCust.get(e.CustomerID).push(e); }
  for (const [cid, list] of uncByCust) { listed(list); review.push({ CustomerID: cid, code: 'OWNER_UNCERTAIN', detail: `${list.length} overweight event(s) (${list.map(evLine).join(', ')}) match an invoice that no strong key ties to one site (name shared or unknown), so it cannot be told which site it belongs to - not written, the reviewer decides` }); }
  // an overweight already on an invoice is compared with the latest weight: a difference is listed, nothing is changed
  const coveredDates = new Set(rows.map((r) => parseReportDate(r['Date'])).filter(Boolean));   // the report must hold rows of that date before saying a booking is no longer there
  const evKg = new Map(); for (const e of events) if (e.type === 'OVERWEIGHT') { const k = `${e.CustomerID}|${e.date}`; evKg.set(k, round2((evKg.get(k) || 0) + Math.round(e.kg * 100) / 100)); }
  for (const k of new Set(already.filter((e) => e.type === 'OVERWEIGHT').map((e) => `${e.CustomerID}|${e.date}`))) {
    const delta = round2((evKg.get(k) || 0) - (owOn.get(k) || 0));
    if (Math.abs(delta) > 0.005) { const [cid, d] = k.split('|'); review.push({ CustomerID: cid, code: 'OVERWEIGHT_CHANGED', detail: `${d}: ${round2(owOn.get(k) || 0)} kg of overweight is on the invoice but the supplier now reports ${round2(evKg.get(k) || 0)} kg (difference ${delta > 0 ? '+' : ''}${delta} kg) - not changed, the reviewer decides` }); }
  }
  for (const [k, kg] of runOwOn) if (!evKg.has(k) && custById.has(k.split("|")[0]) && coveredDates.has(k.split("|")[1]) && k.split("|")[1] >= windowLow && k.split("|")[1] <= high) { const [cid, d] = k.split('|'); review.push({ CustomerID: cid, code: 'OVERWEIGHT_NOT_IN_REPORT', detail: `${d}: ${round2(kg)} kg of overweight is on this run's draft but the supplier no longer reports it (weight corrected or removed) - not changed, the reviewer decides` }); }
  for (const d of owRepeats) review.push({ CustomerID: d.CustomerID, code: 'SUPPLIER_DUPLICATE_ROW', detail: `${d.date}: an identical overweight booking (same bins and weight) appears more than once in the supplier report - counted once (${d.kg} kg), the repeat is not charged again - the reviewer checks it with the supplier` });
  // overweight on a bin matched by size only is listed until it is confirmed
  for (const [cid, arr] of pending) {
    const unsure = arr.filter((e) => e.type === 'OVERWEIGHT' && e.needsOk && !owHistory.has(cid));
    if (!unsure.length) continue;
    listed(unsure);
    review.push({ CustomerID: cid, code: 'OVERWEIGHT_NEEDS_OK', detail: `${unsure.length} overweight event(s) (${unsure.map(evLine).join(', ')}) on a bin the supplier report calls 'Dry Mixed' (general waste here) - not written until you confirm that overweight is charged on it` });
    const rest = arr.filter((e) => !unsure.includes(e));
    if (rest.length) pending.set(cid, rest); else pending.delete(cid);
  }
  if (strict && !useLedger && pending.size) {      // without ledger rows for this run the system cannot tell its own drafts apart: write nothing
    const waitOw = [...pending.values()].flat().filter((e) => e.type === 'OVERWEIGHT');
    review.push({ CustomerID: '(all)', code: 'RUN_NOT_IN_LEDGER', detail: `the invoice ledger has no rows for ${runEvent || 'this run'} (the draft invoices of this window are not created yet, or the run is missing from the ledger) - nothing written yet; ${waitOw.length} overweight event(s) of ${pending.size} customer(s) wait for the drafts and are written on the apply day${waitOw.length ? ': ' + waitOw.slice(0, 200).map((e) => `${e.CustomerID} ${evLine(e)}`).join(', ') + (waitOw.length > 200 ? ` (+${waitOw.length - 200} more)` : '') : ''}` });
    for (const arr of pending.values()) { listed(arr); for (const e of arr) waiting.add(e); }
    pending.clear();
  }
  for (const [cid, evsAll] of pending) {
   try {
    let evs = strict && !applyCredits ? evsAll.filter((e) => e.type === 'OVERWEIGHT') : evsAll;
    if (strict && !carryOver) {      // events dated before this window belong to a closed invoice: shown, not written
      const prevWin = evs.filter((e) => e.date < rangeStart);
      if (prevWin.length) listed(prevWin) && review.push({ CustomerID: cid, code: 'OVERWEIGHT_PREVIOUS_WINDOW', detail: `${prevWin.length} overweight event(s) of the previous window (${prevWin.map((e) => e.date + ' ' + Math.round(e.kg * 100) / 100 + ' kg').join(', ')}) are on no invoice - not written, the reviewer decides` });
      evs = evs.filter((e) => e.date >= rangeStart);
    }
    if (strict && !applyCredits) {
      const held = evsAll.filter((e) => e.type === 'CREDIT');
      if (held.length) creditsHeld.push({ CustomerID: cid, events: held.length, detail: held.map((e) => `${e.date} ${e.waste} x${e.missed}`).join(', ') });
    }
    if (strict && requireHistory && evs.length && !owHistory.has(cid)) {      // customer never billed overweight before: shown, not written
      const ow = evs.filter((e) => e.type === 'OVERWEIGHT');
      if (ow.length) { listed(ow); review.push({ CustomerID: cid, code: 'OVERWEIGHT_NO_HISTORY', detail: `${ow.length} overweight event(s) (${ow.map((e) => e.date + ' ' + Math.round(e.kg * 100) / 100 + ' kg').join(', ')}) but no overweight was billed to this customer on the invoices of the last windows - not written, the reviewer decides` }); evs = evs.filter((e) => e.type !== 'OVERWEIGHT'); }
    }
    if (!evs.length) continue;
    const ds = drafts.get(cid) || [];
    if (ds.length === 0 && notDraft.has(cid)) { listed(evs); review.push({ CustomerID: cid, code: 'INVOICE_NOT_DRAFT', detail: `${notDraft.get(cid).InvoiceNumber} is ${notDraft.get(cid).Status} and cannot be edited: ${evs.length} event(s) (${evs.map(evLine).join(', ')}) ${strict ? 'are not written - the reviewer decides (they are not carried to the next invoice)' : "are carried to the next window's draft (3-day look-back)"}` }); continue; }
    if (ds.length === 0) { listed(evs); review.push({ CustomerID: cid, code: 'NO_DRAFT_INVOICE', detail: `${evs.length} event(s) (${evs.map(evLine).join(', ')}) but no DRAFT invoice in ${rangeStart}..${rangeEnd} - carried to the next run` }); continue; }
    if (ds.length > 1) { listed(evs); review.push({ CustomerID: cid, code: 'SEVERAL_DRAFT_INVOICES', detail: `${ds.map((d) => d.InvoiceNumber).join(', ')} - not guessing which one: ${evs.length} event(s) left for review${evTxt(evs)}` }); continue; }
    const inv = ds[0];
    if (strict) {
      // never edit a draft saved by someone after it was created; if this cannot be proved, write nothing
      if (guardTouched) {
        const cm = createdMs.get(inv.InvoiceNumber), um = xeroUpdatedMs(inv);
        if (cm === undefined || um === null) { listed(evs); review.push({ CustomerID: cid, code: 'DRAFT_STATE_UNKNOWN', detail: `${inv.InvoiceNumber}: cannot prove the draft is untouched (ledger time ${cm === undefined ? 'missing' : 'ok'}, Xero update time ${um === null ? 'missing' : 'ok'}) - ${evs.length} overweight event(s) left for review${evTxt(evs)}` }); continue; }
        if (um > cm + TOUCH_GRACE_MS) { listed(evs); review.push({ CustomerID: cid, code: 'DRAFT_ALREADY_SAVED', detail: `${inv.InvoiceNumber} was saved after the engine created it (someone is working on it, or an earlier automatic update): ${evs.length} overweight event(s) (${evs.map(evLine).join(', ')}) are left for review` }); continue; }
      }
      // The update replaces every line of the draft, so the draft must show its own service lines, be tax exclusive and belong to this customer.
      const cur = inv.LineItems;
      if (!Array.isArray(cur) || cur.some((l) => !l || typeof l !== 'object') || !cur.some((l) => !isOwOrCreditLine(l, itemOverweight))) { listed(evs); review.push({ CustomerID: cid, code: 'DRAFT_LINES_UNKNOWN', detail: `${inv.InvoiceNumber}: Xero returned no usable service lines for this draft - nothing written, ${evs.length} overweight event(s) left for review${evTxt(evs)}` }); continue; }
      if (String(inv.LineAmountTypes || '').toLowerCase() !== 'exclusive') { listed(evs); review.push({ CustomerID: cid, code: 'DRAFT_TAX_MODE', detail: `${inv.InvoiceNumber}: the draft is not 'Exclusive' of GST (${inv.LineAmountTypes || 'unknown'}) and the overweight rate is ex-GST - nothing written, ${evs.length} overweight event(s) left for review${evTxt(evs)}` }); continue; }
      if (!(refId(inv.Reference) === cid || (inv.Contact && byContactId.get(inv.Contact.ContactID) === cid))) { listed(evs); review.push({ CustomerID: cid, code: 'DRAFT_CUSTOMER_MISMATCH', detail: `${inv.InvoiceNumber}: neither the reference (${inv.Reference || 'empty'}) nor the contact (${(inv.Contact && inv.Contact.Name) || 'none'}) matches ${cid} - nothing written, ${evs.length} overweight event(s) left for review${evTxt(evs)}` }); continue; }
      // one unusable event must not hold back the valid ones of the same customer
      const okEv = [], badEv = [];
      for (const e of evs) { const q = Math.round(e.kg * 100) / 100; if (e.type === 'OVERWEIGHT' && Number.isFinite(q) && q > 0 && Number.isFinite(e.rate) && e.rate > 0) okEv.push(e); else badEv.push(e); }
      if (badEv.length) listed(badEv) && review.push({ CustomerID: cid, code: 'OVERWEIGHT_LINE_INVALID', detail: `${inv.InvoiceNumber}: ${badEv.length} overweight event(s) (${badEv.map(evLine).join(', ')}) have no valid kg or rate - not written` });
      if (!okEv.length) continue;
      const hab = owStyle.get(cid), binsWording = !!hab && hab.bins > hab.plain;      // tie or no history = plain wording
      const owLines = okEv.map((e) => ({ date: e.date, line: { ItemCode: itemOverweight, AccountCode: itemOverweight, Description: `${binsWording && Number.isInteger(e.bins) && e.bins > 1 ? `Overweight (${e.bins} Bins)` : 'Overweight'}\nService Date: ${e.date}`, Quantity: Math.round(e.kg * 100) / 100, UnitAmount: e.rate, TaxType: 'OUTPUT' } }));
      const order = finalOrder(cur, owLines, itemOverweight);
      const bodyLines = order.map((w) => (w.n ? { ...w.n.line } : keptLineBody(w.k)));
      const newLines = owLines.map(({ line }) => ({ ...line }));
      if (bodyLines.length !== cur.length + newLines.length || bodyLines.some((l) => 'LineItemID' in l)) { listed(okEv); review.push({ CustomerID: cid, code: 'DRAFT_BODY_MISMATCH', detail: `${inv.InvoiceNumber}: the update could not be built consistently (${bodyLines.length} lines for ${cur.length} + ${newLines.length}) - nothing written${evTxt(okEv)}` }); continue; }
      // The fuel levy covers overweight too: raise the draft's levy line by the same percentage of the added value,
      // only when the present levy matches the expected figure. Otherwise it is left as it is and listed.
      const levyPct = levyPctByCust.get(cid) || 0;
      const levyAt = bodyLines.map((l, i) => (String(l.ItemCode || '') === '4750' ? i : -1)).filter((i) => i >= 0);
      let levyAdded = 0;
      if (levyPct > 30) review.push({ CustomerID: cid, code: 'FUEL_LEVY_NOT_ADJUSTED', detail: `${inv.InvoiceNumber}: the stored fuel levy reads ${levyPct}%, which cannot be right - nothing added; correct the master data` });
      else if (levyPct > 0 && !levyAt.length) review.push({ CustomerID: cid, code: 'FUEL_LEVY_NOT_ADJUSTED', detail: `${inv.InvoiceNumber}: the customer has a ${levyPct}% fuel levy but the draft has no levy line - add it by hand if it applies` });
      else if (levyPct > 0) {
        const base = cur.filter((l) => String(l.ItemCode || '') !== '4750').reduce((t, l) => t + Number(l.Quantity || 0) * Number(l.UnitAmount || 0), 0);
        const have = levyAt.length === 1 ? Number(bodyLines[levyAt[0]].Quantity || 0) * Number(bodyLines[levyAt[0]].UnitAmount || 0) : NaN;
        if (Math.abs(have - round2(base * levyPct / 100)) <= 0.02) {
          const next = round2((base + newLines.reduce((t, l) => t + l.Quantity * l.UnitAmount, 0)) * levyPct / 100);
          levyAdded = round2(next - have);
          bodyLines[levyAt[0]] = { ...bodyLines[levyAt[0]], Quantity: 1, UnitAmount: next };
        } else review.push({ CustomerID: cid, code: 'FUEL_LEVY_NOT_ADJUSTED', detail: `${inv.InvoiceNumber}: the fuel levy on the draft is not ${levyPct}% of its lines, so it was left as it is - add the ${levyPct}% on the overweight by hand if it applies` });
      }
      const body = { InvoiceID: inv.InvoiceID, LineItems: bodyLines };
      if (inv.Reference) body.Reference = inv.Reference;
      updates.push({ CustomerID: cid, InvoiceID: inv.InvoiceID, InvoiceNumber: inv.InvoiceNumber, ContactName: inv.Contact && inv.Contact.Name,
        addedOverweight: newLines.length, addedCredits: 0, addedAmount: round2(newLines.reduce((t, l) => t + l.Quantity * l.UnitAmount, 0)), lines: newLines, body,
        levyAdded, before: { SubTotal: inv.SubTotal, Total: inv.Total, TotalTax: inv.TotalTax, lineCount: cur.length }, firstOverweight: !owHistory.has(cid) });
      okEv.forEach((e) => { wrote.add(e); disposed.add(e); }); evOfUpdate.set(updates[updates.length - 1], okEv);
      continue;
    }
    // Every new line carries its account explicitly. A service credit is booked against the service's own
    // item and account as a negative amount.
    const newLines = evs.map((e) => e.type === 'OVERWEIGHT'
      ? { ItemCode: itemOverweight, AccountCode: itemOverweight, Description: `${fmtDMY(e.date)} - Overweight (${e.bins} Bin${e.bins === 1 ? '' : 's'})`, Quantity: Math.round(e.kg * 100) / 100, UnitAmount: e.rate, TaxType: 'OUTPUT' }
      : { ItemCode: e.itemCode || itemCredit, AccountCode: e.itemCode || '', Description: `Service Credit - ${fmtDMYshort(e.date)} / ${e.waste}`, Quantity: e.missed, UnitAmount: -Math.abs(e.price), TaxType: 'OUTPUT' });
    // existing lines are sent back with their LineItemID so Xero keeps them exactly as they are
    const existing = (inv.LineItems || []).map((l) => {
      const o = { ItemCode: l.ItemCode, Description: l.Description, Quantity: l.Quantity, UnitAmount: l.UnitAmount, TaxType: l.TaxType };
      if (l.LineItemID) o.LineItemID = l.LineItemID;
      if (l.AccountCode) o.AccountCode = l.AccountCode;
      if (l.DiscountRate) o.DiscountRate = l.DiscountRate;
      if (l.DiscountAmount) o.DiscountAmount = l.DiscountAmount;
      if (Array.isArray(l.Tracking) && l.Tracking.length) o.Tracking = l.Tracking.map((t) => ({ Name: t.Name, Option: t.Option }));
      return o;
    });
    const ref = String(inv.Reference || '').trim();
    updates.push({ CustomerID: cid, InvoiceID: inv.InvoiceID, InvoiceNumber: inv.InvoiceNumber, ContactName: inv.Contact && inv.Contact.Name,
      addedOverweight: newLines.filter((l) => l.ItemCode === itemOverweight).length, addedCredits: newLines.filter((l) => /^service credit/i.test(l.Description)).length,
      addedAmount: round2(newLines.reduce((s, l) => s + l.Quantity * l.UnitAmount, 0)), lines: newLines,
      body: { InvoiceID: inv.InvoiceID, Reference: /r$/i.test(ref) ? ref : `${ref}R`, LineItems: [...existing, ...newLines] } });
   } catch (err) {      // one bad record must not stop the other customers
    if (!strict) throw err;
    listed(evsAll); review.push({ CustomerID: cid, code: 'CUSTOMER_ERROR', detail: `could not be processed (${String((err && err.message) || err).slice(0, 160)}) - nothing written for this customer${evTxt(evsAll)}` });
   }
  }
  // one draft claimed by two customers: write neither, list both
  if (strict) {
    const byInv = new Map();
    for (const u of updates) { if (!byInv.has(u.InvoiceID)) byInv.set(u.InvoiceID, []); byInv.get(u.InvoiceID).push(u); }
    for (const us of byInv.values()) {
      if (us.length < 2) continue;
      for (const u of us) {
        const k = updates.indexOf(u); if (k >= 0) updates.splice(k, 1);
        const evU = evOfUpdate.get(u) || [];
        for (const e of evU) wrote.delete(e);
        review.push({ CustomerID: u.CustomerID, code: 'DRAFT_SHARED', detail: `${u.InvoiceNumber} is claimed by ${us.length} customers (${us.map((x) => x.CustomerID).join(', ')}) - nothing written for any of them, check the invoice ledger and the contact: ${evU.length} overweight event(s) left for review${evTxt(evU)}` });
      }
    }
  }
  // control total: an event that is not written, invoiced or listed is reported loudly
  const owEv = events.filter((e) => e.type === 'OVERWEIGHT');
  const alreadySet = new Set(already);
  const lost = strict ? owEv.filter((e) => !alreadySet.has(e) && !disposed.has(e)) : [];
  for (const e of lost) review.push({ CustomerID: e.CustomerID, code: 'EVENT_NOT_ACCOUNTED', detail: `overweight ${e.date} ${Math.round(e.kg * 100) / 100} kg is neither written nor listed (control total) - please check it by hand` });
  stats.control = !strict ? null : { overweightEvents: owEv.length, written: owEv.filter((e) => wrote.has(e)).length, alreadyOnInvoice: owEv.filter((e) => alreadySet.has(e)).length, listedForReview: owEv.filter((e) => disposed.has(e) && !wrote.has(e) && !alreadySet.has(e) && !waiting.has(e)).length, waitingForDrafts: owEv.filter((e) => waiting.has(e)).length, notAccounted: lost.length };
  for (const h of creditsHeld) review.push({ CustomerID: h.CustomerID, code: 'SERVICE_CREDIT_FOR_REVIEW', detail: `${h.events} service credit event(s) (${h.detail}) are not written - the reviewer decides credits case by case` });
  stats.noAllowanceOrRate = Object.values(stats.noAllowanceOrRate.reduce((a, x) => { const k = `${x.CustomerID}|${x.waste}`; a[k] = a[k] || { ...x, events: 0 }; a[k].events++; return a; }, {}));
  return { updates, review, alreadyApplied: already, events: events.map((e) => (e.type === 'OVERWEIGHT' ? { type: e.type, CustomerID: e.CustomerID, date: e.date, kg: Math.round(e.kg * 100) / 100, rate: e.rate, bins: e.bins } : { type: e.type, CustomerID: e.CustomerID, date: e.date, missed: e.missed, price: e.price })), stats, counts: { events: events.length, overweightEvents: [...ow.values()].length, creditEvents: [...cr.values()].length, updates: updates.length, review: review.length, alreadyApplied: already.length, creditsHeld: creditsHeld.length } };
}
// ---- supplier check: what the supplier serviced and charged, compared with the contract.
// Pure function with the same matching rules as reconcile(), so both agree on each booking.
// Booking revenue in the supplier report already includes the supplier's fuel levy.
function supplierCheck({ rows, customers, services, asOf, days = 14, levyPct = 5 }) {
  const custById = new Map(customers.map((c) => [c.CustomerID, c]));
  const svcBySup = new Map();
  for (const s of services) {
    if (!custById.has(s.CustomerID) || String(s.SupplierID || 'PRIMARY').toUpperCase() !== 'PRIMARY') continue;
    const a = s.Attributes || {};
    const rec = { CustomerID: s.CustomerID, ServiceID: s.ServiceID, sup: padSupplier(s.SupplierCustomerNumber), waste: String(a.WasteType || '').toUpperCase(), litres: binLitres(a.BinSize),
      allowance: a.WeightAllowance === undefined || a.WeightAllowance === null || a.WeightAllowance === '' ? null : num(a.WeightAllowance),
      supplierOwRate: a.SupplierOverweightRate === undefined || a.SupplierOverweightRate === null || a.SupplierOverweightRate === '' ? null : num(a.SupplierOverweightRate),
      cost: typeof s.CostPerBin === 'number' ? Math.abs(s.CostPerBin) : null, bins: num(s.BinQuantity), days: String(s.ServiceDay || ''), supplierName: String(a.SupplierWasteName || '').trim().toLowerCase() };
    if (!rec.sup) continue;
    if (!svcBySup.has(rec.sup)) svcBySup.set(rec.sup, []);
    svcBySup.get(rec.sup).push(rec);
  }
  const from = shiftDays(asOf, -days);
  const lv = 1 + levyPct / 100;
  const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const res = { asOf, from, days, bookingsChecked: 0, overcharge: new Map(), overServiced: [], binMismatch: new Map(), offSchedule: [], unmatched: 0, skippedNoCost: 0 };
  const perSvcDate = new Map(), unitsBySvc = new Map();
  for (const r of rows) {
    const date = parseReportDate(r['Date']); if (!date || date < from || date > asOf) continue;
    if (!['I', 'C', 'F'].includes(String(r['Status-Booking']).trim())) continue;
    const code = String(r['Serv. Code'] || '').trim().toUpperCase();
    if (code !== 'RL' && code !== 'FL') continue;
    const cands = svcBySup.get(padSupplier(r['Customer Number']));
    if (!cands) { res.unmatched++; continue; }
    const { waste, c } = bookingServices(cands, r['Waste Type Description'], r['Cont. Type']);
    if (c.length !== 1) { res.unmatched++; continue; }
    const svc = c[0]; const cust = custById.get(svc.CustomerID);
    if (nameSim(r['Name'], cust.SiteName) < 0.5) { res.unmatched++; continue; }
    const served = num(r['Qty. Serviced']), sched = num(r['Qty Sch.']), weight = num(r['Weight']), charged = num(r['Booking Revenue']);
    res.bookingsChecked++;
    const site = cust.SiteName;
    // 1. more bins serviced than were scheduled
    if (served > sched) res.overServiced.push({ CustomerID: svc.CustomerID, site, date, waste, sched, served });
    // 2. weekday the contract does not list (information only)
    const dow = DOW[new Date(date + 'T00:00:00Z').getUTCDay()];
    if (svc.days && /[A-Za-z]{2}/.test(svc.days) && !/on\s*call/i.test(svc.days) && !svc.days.split(/[\/,]/).map((x) => x.trim().slice(0, 2)).includes(dow)) res.offSchedule.push({ CustomerID: svc.CustomerID, site, date, waste, dow, contract: svc.days });
    // 3. the rate charged per bin (levy removed). Single bookings are noisy, so only a rate that repeats
    // on most bookings of a service counts.
    const k = `${svc.ServiceID}|${date}`; const pd = perSvcDate.get(k) || { svc, site, date, waste, sched: 0 }; pd.sched += sched; perSvcDate.set(k, pd);
    if (served > 0 && charged > 0) {
      if (svc.cost === null || svc.cost <= 0) { res.skippedNoCost++; continue; }
      const unit = Math.round((charged / served / lv) * 100) / 100;
      const g = unitsBySvc.get(svc.ServiceID) || { svc, site, waste, units: [] }; g.units.push({ date, unit, served }); unitsBySvc.set(svc.ServiceID, g);
    }
  }
  for (const g of unitsBySvc.values()) {
    const cnt = new Map(); for (const u of g.units) cnt.set(u.unit, (cnt.get(u.unit) || 0) + 1);
    const [modeUnit, modeCount] = [...cnt.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    if (modeCount < 3 || modeCount / g.units.length < 0.5 || modeUnit <= g.svc.cost + 0.05) continue;
    const hits = g.units.filter((u) => u.unit === modeUnit);
    res.overcharge.set(g.svc.ServiceID, { CustomerID: g.svc.CustomerID, site: g.site, waste: g.waste, litres: g.svc.litres, unitCharged: modeUnit, unitContract: g.svc.cost, bookings: hits.length,
      over: hits.reduce((s, u) => s + (modeUnit - g.svc.cost) * u.served * lv, 0), dates: hits.map((u) => u.date) });
  }
  // 4. bins scheduled by the supplier vs bins billed in the master data
  for (const pd of perSvcDate.values()) {
    if (pd.sched > 0 && pd.svc.bins > 0 && pd.sched !== pd.svc.bins) {
      const key = `${pd.svc.ServiceID}|${pd.sched}`;
      const e = res.binMismatch.get(key) || { CustomerID: pd.svc.CustomerID, site: pd.site, waste: pd.waste, masterBins: pd.svc.bins, supplierBins: pd.sched, dates: [] };
      e.dates.push(pd.date); res.binMismatch.set(key, e);
    }
  }
  const round2u = (n) => Math.round(n * 100) / 100;
  const overcharge = [...res.overcharge.values()].map((e) => ({ ...e, over: round2u(e.over) })).sort((a, b) => b.over - a.over);
  return { asOf, from, days, bookingsChecked: res.bookingsChecked, unmatched: res.unmatched, skippedNoCost: res.skippedNoCost,
    overcharge, overchargeTotal: round2u(overcharge.reduce((s, e) => s + e.over, 0)),
    overServiced: res.overServiced, binMismatch: [...res.binMismatch.values()].filter((e) => e.dates.length >= 2), offSchedule: res.offSchedule };
}

// Build the overweight and credit lines for this window, pick the draft invoice for each,
// then run the supplier check.
const run = $('Normalize Recon Params').first().json;
let csvText = run.csvText;
if (!csvText) { try { csvText = $('Read Report Text').first().json.csvText; } catch (e) { csvText = ''; } }
if (!csvText) throw new Error('No report text available');
let customers = $('Supabase - Get Active Customers').all().map((i) => i.json).filter((r) => r && r.CustomerID);
let services = $('Supabase - Get Active Services').all().map((i) => i.json).filter((r) => r && r.ServiceID);
const nameUniverse = customers;
if (run.OnlyCustomerIDs.length) { customers = customers.filter((c) => run.OnlyCustomerIDs.includes(c.CustomerID)); services = services.filter((s) => run.OnlyCustomerIDs.includes(s.CustomerID)); }
const invoices = $('Xero - Get Invoices For Ledger').all().flatMap((i) => (i.json && i.json.Invoices) || []);
// The Xero read stops after 40 pages of 100. A full 40th page means the list is cut off, so nothing is reconciled.
const xeroPages = $('Xero - Get Invoices For Ledger').all().map((i) => i.json || {});
const xeroLastPage = xeroPages.length ? xeroPages[xeroPages.length - 1] : {};
if (xeroPages.length >= 40 && Array.isArray(xeroLastPage.Invoices) && xeroLastPage.Invoices.length >= 100) return [{ json: { run: { ...run, csvText: undefined }, updates: [], review: [{ CustomerID: '(all)', code: 'XERO_LIST_CUT_OFF', detail: 'the Xero invoice list reached the 40-page limit (cut off): nothing was reconciled - raise the page limit in Xero - Get Invoices For Ledger' }], alreadyApplied: [], events: [], stats: { reportRows: 0, inScope: 0 }, counts: {}, supplier: null, invoiceCount: invoices.length } }];
const rows = parseCsv(csvText);
let ledgerRows = []; try { ledgerRows = $('Supabase - Get Invoice Ledger').all().map((i) => i.json).filter((r) => r && r.XeroInvoiceNumber); } catch (e) { /* ledger node missing: fall back to the invoice date rule */ }
const out = reconcile({ rows, customers, nameUniverse, services, invoices, rangeStart: run.rangeStart, rangeEnd: run.rangeEnd, asOf: run.AsOfDate, lookbackDays: 3, ledgerRows, runEvent: `P3-${run.RunType}-${run.rangeStart}`, style: 'strict', applyCredits: false, guardTouched: true, carryOver: false, requireHistory: false });
const supplier = supplierCheck({ rows, customers, services, asOf: run.AsOfDate, days: 14 });
return [{ json: { run: { ...run, csvText: undefined }, ...out, supplier, invoiceCount: invoices.length } }];
