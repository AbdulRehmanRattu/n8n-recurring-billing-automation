// Invoice builder: grouping, quantities, fuel levy and header rules.
// Pure function with no I/O: master data rows in, invoices out.

function buildInvoices(rows, opts) {
  const { rangeStart, rangeEnd, invoiceDate, dueDays } = opts; // 'YYYY-MM-DD' strings, inclusive range
  const DAY = 86400000;
  const DAY_MAP = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
  const WASTE_LABEL = { GW: 'General Waste', CM: 'Commingled Recycling', RL: 'Recycling', OR: 'Organic', CA: 'Cardboard', PA: 'Paper', RENT: 'Bin Rental', GT: 'Grease Trap' };

  const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const mondayOf = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  const rs = utc(rangeStart), re = utc(rangeEnd);

  const norm = (v) => String(v ?? '').trim();
  const normUpper = (v) => norm(v).toUpperCase();
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const numOrNull = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

  function parseServiceDays(s) {
    if (!s) return [];
    return String(s).split(/[/,]/g).map((x) => x.trim()).filter(Boolean).map((x) => x.slice(0, 2));
  }
  function parseFuelLevyPct(v) {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(String(v).trim().replace('%', ''));
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (n > 0 && n <= 1) return n * 100;
    return n;
  }
  function weeksTouched() { let c = mondayOf(rs), n = 0; while (c <= re) { n++; c += 7 * DAY; } return n; }

  function serviceDates(row) {
    const frequency = Number(row['Frequency']) || 0;
    const listed = parseServiceDays(String(row['Service Days'] ?? row['ServiceDays'] ?? row['Service_Days'] ?? ''))
      .map((dc) => DAY_MAP[dc]).filter((n) => n !== undefined).sort((a, b) => a - b);
    const out = [];
    // A fortnightly (0.5) or four-weekly (0.25) service is collected on a fixed 14 or 28 day cycle.
    // When the service has an anchor date, the collection dates are counted from it.
    const periodDays = frequency === 0.5 ? 14 : (frequency === 0.25 ? 28 : 0);
    const anchorTxt = norm(row['Anchor Date']);
    if (periodDays && listed.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(anchorTxt) && listed.includes(new Date(utc(anchorTxt)).getUTCDay())) {
      const a = utc(anchorTxt), span = periodDays * DAY;
      for (let t = rs; t <= re; t += DAY) {
        if (listed.includes(new Date(t).getUTCDay()) && (((t - a) % span) + span) % span === 0) out.push(t);
      }
      if (!out.length) row.__nothingDue = true;   // the cycle has no collection in this window
      return out.map(iso);
    }
    if (frequency > 0 && listed.length > 0) {
      const anchor = mondayOf(rs);
      const weeks = new Map();
      for (let t = rs; t <= re; t += DAY) {
        if (listed.includes(new Date(t).getUTCDay())) {
          const w = Math.floor((t - anchor) / (7 * DAY));
          if (!weeks.has(w)) weeks.set(w, []);
          weeks.get(w).push(t);
        }
      }
      for (const [w, dates] of Array.from(weeks.entries()).sort((a, b) => a[0] - b[0])) {
        if (Number.isInteger(frequency)) out.push(...dates.slice(0, frequency));
        else if (frequency === 0.5) { if (w % 2 === 0 && dates.length > 0) out.push(dates[0]); }
        else { const take = Math.max(0, Math.floor((dates.length * frequency) / listed.length)); out.push(...dates.slice(0, take)); }
      }
    }
    return out.map(iso);
  }

  const rentalWeeks = opts.rentWeeks === 2 ? 2 : weeksTouched();   // 2 weeks of rent per fortnightly invoice, otherwise the weeks touched by the window
  const groups = new Map();
  const skipped = []; // rows are never silently dropped: reported back
  const notDue = [];  // cycle services with nothing due in this window, listed for review
  for (const row of rows) {
    const wasteType = normUpper(row['Waste Type']);
    if (wasteType === 'GT') { skipped.push({ reason: 'GREASE_TRAP_EXCLUDED', CustomerID: row['Customer ID'], SupplierCustomerID: norm(row['Supplier Customer ID']) }); continue; }
    const supplierId = norm(row['Supplier Customer ID']);
    if (!supplierId) { skipped.push({ reason: 'NO_SUPPLIER_CUSTOMER_ID', CustomerID: row['Customer ID'], wasteType }); continue; }
    if (!groups.has(supplierId)) groups.set(supplierId, { SupplierCustomerID: supplierId, LineItems: [] });
    const itemCode = norm(row['Item Code']);
    const isRent = wasteType === 'RENT' || itemCode === '4700';
    const binQty = Number(row['Bin Quantity'] || 1) || 1;
    const freq = Number(row['Frequency'] ?? 0) || 0;
    const dates = isRent ? [] : serviceDates(row);
    groups.get(supplierId).LineItems.push({
      WWCustomerID: row['Customer ID'], CustomerName: row['Business Name'], ServiceType: row['Service Type'], BinSize: row['Bin Size (m3)'],
      WasteType: row['Waste Type'], BinQuantity: row['Bin Quantity'], ItemCode: row['Item Code'], SalePerBin: row['Sale per Bin'],
      IsRent: isRent, BillableQty: isRent ? freq * binQty * rentalWeeks : null, ServiceDates: dates, NothingDue: row.__nothingDue === true && !isRent,
      OnCall: !isRent && /on\s*call/i.test(String(row['Service Days'] ?? '')) && String(row['Bill Every Run'] ?? '').toLowerCase() !== 'true',
      FuelLevyPct: parseFuelLevyPct(row['Fuel Levy'] ?? row.FuelLevy ?? row['FuelLevy'] ?? row['Fuel_Levy']),
      Region: row['State'], Frequency: row['Frequency'], ServiceDays: row['Service Days'], AnchorDate: norm(row['Anchor Date']),
    });
  }

  const invoices = [];
  for (const g of groups.values()) {
    const first = g.LineItems[0];
    const lines = [];
    for (const li of g.LineItems) {
      // A cycle service with nothing due is left off the invoice and listed for review.
      if (li.NothingDue) { notDue.push({ CustomerID: li.WWCustomerID, detail: `${li.WasteType} every ${Number(li.Frequency) === 0.5 ? 14 : 28} days counted from ${li.AnchorDate}: nothing is due ${rangeStart} to ${rangeEnd}, so it is not billed - if the supplier did collect, correct the cycle date` }); continue; }
      if (li.OnCall) continue;      // on-call services are billed when collected, not on every run
      const wasteTypeCode = normUpper(li.WasteType);
      let desc = '';
      if (li.BinSize) { const liters = Math.round(Number(li.BinSize) * 1000); if (!Number.isNaN(liters) && liters > 0) desc += `${liters}L `; }
      const label = WASTE_LABEL[wasteTypeCode] || WASTE_LABEL[li.WasteType] || li.WasteType || 'Waste';
      desc += `${label}`;
      if (wasteTypeCode !== 'RENT') desc += ' Bin';
      if (li.ServiceType) desc += ` (${li.ServiceType})`;
      desc = desc.trim() || 'Waste Management Service';
      const binQty = Number(li.BinQuantity || 1) || 1;
      const billable = li.BillableQty !== undefined && li.BillableQty !== null ? numOrNull(li.BillableQty) : null;
      const itemCode = li.ItemCode ? String(li.ItemCode).trim() : '';
      const base = { UnitAmount: Number(li.SalePerBin || 0), TaxType: 'OUTPUT' };
      // The account code is always sent with the item code: some Xero items have no default
      // sales account, and a line without an account cannot be approved.
      const codeProps = itemCode ? { ItemCode: itemCode, AccountCode: itemCode } : { AccountCode: '200' };
      const dates = billable === null ? li.ServiceDates : [];
      if (dates.length > 0) {
        const counts = {};
        for (const d of dates) counts[d] = (counts[d] || 0) + 1;
        for (const [d, c] of Object.entries(counts)) lines.push({ Description: `${desc}\nService Date: ${d}`, Quantity: binQty * Number(c), ...base, ...codeProps });
      } else {
        const qty = billable !== null && !Number.isNaN(billable) ? billable : binQty;
        lines.push({ Description: desc, Quantity: qty, ...base, ...codeProps });
      }
    }
    let fuelPct = 0;
    for (const li of g.LineItems) { if (li.FuelLevyPct > 0) { fuelPct = li.FuelLevyPct; break; } }
    if (fuelPct > 0) {
      const base = lines.reduce((s, l) => (String(l.ItemCode || '') === '4750' ? s : s + Number(l.Quantity || 0) * Number(l.UnitAmount || 0)), 0);
      const levy = round2(base * (fuelPct / 100));
      if (levy > 0) lines.push({ ItemCode: '4750', AccountCode: '4750', Description: 'Fuel levy', Quantity: 1, UnitAmount: levy });
    }
    if (lines.length === 0) { if (!g.LineItems.every((l) => l.NothingDue || l.OnCall)) skipped.push({ reason: 'NO_BILLABLE_LINES', SupplierCustomerID: g.SupplierCustomerID, CustomerID: first.WWCustomerID }); continue; }
    const due = new Date(utc(invoiceDate) + (dueDays || 0) * DAY).toISOString().slice(0, 10);
    invoices.push({
      SupplierCustomerID: g.SupplierCustomerID,
      CustomerIDs: Array.from(new Set(g.LineItems.map((l) => l.WWCustomerID))),
      ContactName: first.CustomerName,
      FuelLevyPct: fuelPct,                                   // lets the duplicate check recalculate the levy when lines billed elsewhere are left out
      Invoice: { Type: 'ACCREC', Status: 'DRAFT', Date: invoiceDate, DueDate: due, LineAmountTypes: 'Exclusive', CurrencyCode: 'AUD', Reference: first.WWCustomerID, LineItems: lines },
    });
  }
  return { invoices, skipped, notDue, rentalWeeks };
}

// ---- Build this window's invoices, resolve each Xero contact, skip anything already
// invoiced and hold anything doubtful.
const run = $('Normalize Run Params').first().json;
const customers = $('Supabase - Get Active Customers').all().map((i) => i.json).filter((r) => r && r.CustomerID);
const services = $('Supabase - Get Active Services').all().map((i) => i.json).filter((r) => r && r.ServiceID);
const contracts = $('Supabase - Get Active Contracts').all().map((i) => i.json).filter((r) => r && r.ContractID);
const xeroContacts = $('Xero - Get All Contacts').all().flatMap((i) => (i.json && i.json.Contacts) || []);
const xeroExisting = $('Xero - Get Existing Invoices In Window').all().flatMap((i) => (i.json && i.json.Invoices) || []);
// Never judge from a truncated list: if Xero says more invoices match than arrived,
// stop the run instead of guessing.
{ const pg = $('Xero - Get Existing Invoices In Window').all().map((i) => i.json && i.json.pagination).filter(Boolean);
  const want = pg.reduce((m, q) => Math.max(m, Number(q.itemCount) || 0), 0);
  if (want > xeroExisting.length) throw new Error(`Xero reported ${want} invoices in the look-up window but only ${xeroExisting.length} arrived - the list is truncated, nothing can be judged (check the paging option of the Xero node)`); }
// ledger rows written by earlier attempts of this same run
const safeAll = (n) => { try { return $(n).all().map((i) => i.json).filter(Boolean); } catch (e) { return []; } };
const runEventId = `P3-${run.RunType}-${run.rangeStart}`;
const ledgerByCust = new Map();
for (const r of safeAll('Supabase - Get Run Ledger')) {
  if (!r.CustomerID || !r.XeroInvoiceNumber || r.SourceEventID !== runEventId) continue;
  if (!ledgerByCust.has(r.CustomerID)) ledgerByCust.set(r.CustomerID, []);
  ledgerByCust.get(r.CustomerID).push(r);
}

const custById = new Map(customers.map((c) => [c.CustomerID, c]));
const contractByCust = new Map();
for (const k of contracts) if (!contractByCust.has(k.CustomerID)) contractByCust.set(k.CustomerID, k);

function padSupplier(s) {
  s = String(s ?? '').trim();
  const m = s.match(/^(\d+)\.(\d+)([A-Za-z]?)$/);
  return m ? `${m[1]}.${m[2].padEnd(3, '0')}${m[3].toUpperCase()}` : s;
}
function acctSupplier(a) { return padSupplier(String(a ?? '').trim().replace(/^ID\d+\s*-\s*/i, '')); }
const STOP = new Set(['the', 'pty', 'ltd', 'and', 'co', 'living', 'demo', 'waste']);
const toks = (x) => new Set((String(x ?? '').toLowerCase().replace(/&/g, ' and ').match(/[a-z0-9]+/g) || []).filter((t) => !STOP.has(t)));
function nameSim(a, b) {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const t of A) if (B.has(t)) n++;
  return n / Math.min(A.size, B.size);
}
const normName = (s) => String(s ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

// ---- map the master data to the builder's column names, in a stable order
const rows = services
  .filter((s) => custById.has(s.CustomerID))
  .filter((s) => !run.OnlyCustomerIDs.length || run.OnlyCustomerIDs.includes(s.CustomerID))
  .sort((a, b) => (a.CustomerID === b.CustomerID ? (parseInt(String(a.ServiceID).replace(/\D/g, ''), 10) || 0) - (parseInt(String(b.ServiceID).replace(/\D/g, ''), 10) || 0) : String(a.CustomerID).localeCompare(String(b.CustomerID))))
  .map((s) => {
    const a = s.Attributes || {}; const c = custById.get(s.CustomerID);
    return {
      'Customer ID': s.CustomerID, 'Supplier Customer ID': padSupplier(s.SupplierCustomerNumber), 'Business Name': c.SiteName,
      'Service Type': s.ServiceType ?? '', 'Bin Quantity': s.BinQuantity ?? '', 'Bin Size (m3)': a.BinSize ?? '', 'Item Code': a.ItemCode ?? '',
      'Waste Type': a.WasteType ?? '', 'Fuel Levy': a.FuelLevy ?? '', 'Frequency': s.Frequency ?? '', 'Service Days': s.ServiceDay ?? '',
      'Sale per Bin': s.SalePerBin ?? '', 'State': c.State ?? '', 'Anchor Date': a.AnchorDate ?? '', 'Bill Every Run': a.BillEveryRun ?? '',
    };
  });
const orphanServices = services.filter((s) => !custById.has(s.CustomerID) && (!run.OnlyCustomerIDs.length || run.OnlyCustomerIDs.includes(s.CustomerID))).length;

const built = buildInvoices(rows, { rangeStart: run.rangeStart, rangeEnd: run.rangeEnd, invoiceDate: run.InvoiceDate, dueDays: run.DueDays, rentWeeks: run.RentWeeks });

// ---- existing Xero invoices per contact
// The same customer can sit under another contact, so match by contact id or by name
// to prevent double billing.
const existingByContact = new Map();
const existingByName = new Map();
const existingByRef = new Map();       // invoices can also be tied to a customer through their Reference field
const existingByNumber = new Map();
const normRef = (x) => String(x || '').trim().toUpperCase().replace(/^(ID\d+)R$/, '$1');
const addTo = (map, key, rec) => { if (!key) return; if (!map.has(key)) map.set(key, []); map.get(key).push(rec); };
for (const inv of xeroExisting) {
  const st = String(inv.Status || '').toUpperCase();
  if (st === 'VOIDED' || st === 'DELETED') continue;
  const lines = Array.isArray(inv.LineItems) ? inv.LineItems : [];
  // ex-GST value of the invoice's own service lines (overweight and credit lines are added later)
  const exclusive = !inv.LineAmountTypes || String(inv.LineAmountTypes).toUpperCase() === 'EXCLUSIVE';
  const baseSub = exclusive && lines.length ? Math.round(lines.filter((l) => !['4730', '5001'].includes(String(l.ItemCode || '').trim()) && !/^service credit\b/i.test(String(l.Description || '').trim())).reduce((s, l) => s + (Number.isFinite(Number(l.LineAmount)) ? Number(l.LineAmount) : Number(l.Quantity) * Number(l.UnitAmount)), 0) * 100) / 100 : null;
  const rec = { InvoiceNumber: inv.InvoiceNumber, Status: inv.Status, Date: String(inv.DateString || '').slice(0, 10), Total: inv.Total, Contact: inv.Contact && inv.Contact.Name, baseSub, exclusive,
    lines: lines.map((l) => ({ ItemCode: String(l.ItemCode || '').trim(), Description: String(l.Description || ''), Quantity: Number(l.Quantity), UnitAmount: Number(l.UnitAmount) })),
    hasLines: lines.length > 0, codes: lines.map((l) => String(l.ItemCode || '').trim()).filter(Boolean), descs: lines.map((l) => normName(String(l.Description || '').split('\n')[0])) };
  addTo(existingByContact, inv.Contact && inv.Contact.ContactID, rec);
  addTo(existingByName, normName(inv.Contact && inv.Contact.Name), rec);
  addTo(existingByRef, normRef(inv.Reference), rec);
  existingByNumber.set(rec.InvoiceNumber, rec);
}

const activeContacts = xeroContacts.filter((c) => String(c.ContactStatus || 'ACTIVE').toUpperCase() === 'ACTIVE');
const bySupplier = new Map();
for (const c of activeContacts) {
  if (!c.AccountNumber) continue;
  const k = acctSupplier(c.AccountNumber);
  if (!bySupplier.has(k)) bySupplier.set(k, []);
  bySupplier.get(k).push(c);
}
const contactById = new Map(xeroContacts.map((c) => [c.ContactID, c]));
const byName = new Map();
for (const c of activeContacts) { const k = normName(c.Name); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(c); }

const ready = [], held = [], alreadyInvoiced = [], notes = [], duplicates = [];
// ---- service line helpers: an invoice is judged by its lines (item code and service date)
const NOT_SERVICE = new Set(['4730', '4750', '5001']);                      // overweight, fuel levy, service credit: added or derived later
const svcDatesOfLine = (l) => [...String(l.Description || '').matchAll(/Service Date:\s*(\d{4}-\d{2}-\d{2})/g)].map((mm) => mm[1]);
// a dated line typed by hand without an item code is a service line too
const isServiceLine = (l) => { const c = String(l.ItemCode || '').trim(), d = String(l.Description || '').trim(); return !NOT_SERVICE.has(c) && !/^service credit\b/i.test(d) && !/\b(over ?weight|excess ?weight)\b/i.test(d.split('\n')[0]) && (c !== '' || svcDatesOfLine(l).length > 0); };
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const hold = (spec, code, detail) => held.push({ SupplierCustomerID: spec.SupplierCustomerID, CustomerIDs: spec.CustomerIDs, ContactName: spec.ContactName, code, detail });

for (const spec of built.invoices) {
  const custIds = spec.CustomerIDs;
  if (custIds.length !== 1) { hold(spec, 'SUPPLIER_ID_SHARED_BY_CUSTOMERS', `Supplier customer number ${spec.SupplierCustomerID} is used by ${custIds.join(', ')}`); continue; }
  const cust = custById.get(custIds[0]);
  const contract = contractByCust.get(custIds[0]);
  if (!contract) { hold(spec, 'NO_ACTIVE_CONTRACT', `No active CONTRACT_MASTER row for ${custIds[0]}`); continue; }
  // a line without an account can never be approved in Xero: hold the invoice and say so
  const noAccount = spec.Invoice.LineItems.filter((l) => !String(l.AccountCode || '').trim());
  if (noAccount.length) { hold(spec, 'LINE_WITHOUT_ACCOUNT', `${noAccount.length} line(s) have no account code: ${noAccount.map((l) => String(l.Description).split('\n')[0]).join('; ')}`); continue; }
  const badPrice = spec.Invoice.LineItems.filter((l) => !(Number(l.UnitAmount) > 0));
  if (badPrice.length) { hold(spec, 'MISSING_OR_ZERO_PRICE', `${badPrice.length} line(s) have no price: ${badPrice.map((l) => l.Description.split('\n')[0]).join('; ')}`); continue; }

  // ---- Xero contact resolution: stored id, then supplier customer number, then exact name. Never guess.
  let contact = null, method = null, why = null;
  if (cust.XeroContactID) {
    const c = contactById.get(cust.XeroContactID);
    if (c && String(c.ContactStatus || 'ACTIVE').toUpperCase() === 'ACTIVE') { contact = c; method = 'STORED_ID'; }
    else notes.push(`${custIds[0]}: stored XeroContactID not found/active in Xero - re-resolving by supplier number`);
  }
  if (!contact) {
    const hits = bySupplier.get(padSupplier(spec.SupplierCustomerID)) || [];
    if (hits.length === 1) {
      const sim = nameSim(spec.ContactName, hits[0].Name);
      if (sim >= 0.5) { contact = hits[0]; method = 'SUPPLIER_NUMBER'; }
      else { hold(spec, 'CONTACT_NAME_MISMATCH', `Supplier number ${spec.SupplierCustomerID} matches Xero contact '${hits[0].Name}' but the customer is '${spec.ContactName}' - check the number before billing`); continue; }
    } else if (hits.length > 1) { hold(spec, 'AMBIGUOUS_CONTACT', `Supplier number ${spec.SupplierCustomerID} matches ${hits.length} Xero contacts: ${hits.map((h) => h.Name).join(' | ')}`); continue; }
    else {
      const nm = byName.get(normName(spec.ContactName)) || [];
      if (nm.length === 1) { contact = nm[0]; method = 'EXACT_NAME'; }
      else { hold(spec, 'NO_XERO_CONTACT', `No Xero contact with supplier number ${spec.SupplierCustomerID}${nm.length > 1 ? ` and ${nm.length} contacts share the name` : ' and no exact name match'}`); continue; }
    }
  }
  let lines = spec.Invoice.LineItems;
  let partial = null;
  const ex = [...(existingByContact.get(contact.ContactID) || []), ...(existingByName.get(normName(contact.Name)) || []), ...(existingByName.get(normName(spec.ContactName)) || []), ...(existingByRef.get(custIds[0]) || [])];
  const dedup = ex.filter((e, i) => ex.findIndex((o) => o.InvoiceNumber === e.InvoiceNumber) === i);
  const existingRec = (list) => list.map((e) => ({ InvoiceNumber: e.InvoiceNumber, Status: e.Status, Date: e.Date, Total: e.Total, Contact: e.Contact, BaseSubTotal: e.baseSub, Exclusive: e.exclusive, Lines: e.lines }));
  const skipRec = (reason, list) => ({ SupplierCustomerID: spec.SupplierCustomerID, CustomerID: custIds[0], ContactName: contact.Name, reason,
    expectedSubTotal: r2(spec.Invoice.LineItems.reduce((t, l) => t + Number(l.Quantity) * Number(l.UnitAmount), 0)),
    expectedLines: spec.Invoice.LineItems.map((l) => ({ ItemCode: String(l.ItemCode || '').trim(), Description: String(l.Description || '').split('\n')[0], UnitAmount: Number(l.UnitAmount) })),
    existing: existingRec(list) });

  // ---- the same service line billed on two invoices of one customer is a double bill: always reported
  { const seen = new Map();
    for (const e of dedup) for (const l of e.lines) {
      if (!isServiceLine(l) || !String(l.ItemCode || '').trim()) continue;
      for (const d of svcDatesOfLine(l)) { const k = `${l.ItemCode}|${d}`; if (!seen.has(k)) seen.set(k, new Map()); if (!seen.get(k).has(e.InvoiceNumber)) seen.get(k).set(e.InvoiceNumber, { Status: e.Status, Quantity: l.Quantity, UnitAmount: l.UnitAmount }); }
    }
    for (const [k, byInv] of seen) if (byInv.size > 1) { const [code, d] = k.split('|'); duplicates.push({ CustomerID: custIds[0], ContactName: contact.Name, ItemCode: code, ServiceDate: d, Invoices: [...byInv].map(([n, v]) => ({ InvoiceNumber: n, ...v })) }); }
  }

  if (!run.Force) {
    // A. this run already created the customer's invoice and it still exists in Xero: build nothing more
    const ledgerLive = (ledgerByCust.get(custIds[0]) || []).map((r) => existingByNumber.get(r.XeroInvoiceNumber)).filter(Boolean);      // looked up by invoice number, so it counts wherever it sits now
    if (ledgerLive.length) { alreadyInvoiced.push(skipRec('SAME_RUN_LEDGER', ledgerLive)); continue; }
  }
  {
    // B. line level check, also on a forced run.
    // (item code, service date) pairs already billed on any invoice that is not voided or deleted,
    // counted per bin, so a second bin of the same item on the same day is not taken as billed.
    // A hand-typed line can carry another item code, so a line with the same first description
    // line on the same date also counts, once.
    const descKey = (l) => normName(String(l.Description || '').split('\n')[0]);
    const itemKey = (l) => String(l.ItemCode || '').trim() || `~${descKey(l)}`;
    const dated = lines.filter((l) => svcDatesOfLine(l).length > 0 && isServiceLine(l));
    const wanted = new Map();                          // 'item|date' of this draft -> description key
    for (const l of dated) for (const d of svcDatesOfLine(l)) wanted.set(`${itemKey(l)}|${d}`, descKey(l));
    const billed = new Map(), billedQty = new Map();
    for (const e of dedup) for (const l of e.lines) {
      if (!isServiceLine(l)) continue;
      for (const d of svcDatesOfLine(l)) {
        const own = `${itemKey(l)}|${d}`, dk = descKey(l);
        const k = wanted.has(own) ? own : ([...wanted].find(([key, text]) => text && text === dk && key.endsWith(`|${d}`)) || [own])[0];
        if (!billed.has(k)) billed.set(k, []);
        if (!billed.get(k).includes(e.InvoiceNumber)) billed.get(k).push(e.InvoiceNumber);
        billedQty.set(k, (billedQty.get(k) || 0) + (Number(l.Quantity) || 0));
      }
    }
    const lineKeys = (l) => svcDatesOfLine(l).map((d) => `${itemKey(l)}|${d}`);
    if (dated.length) {
      // a pair billed for fewer bins than needed now is held for a person, never silently skipped
      const needQty = new Map();
      for (const l of dated) for (const k of lineKeys(l)) needQty.set(k, (needQty.get(k) || 0) + (Number(l.Quantity) || 0));
      const short = [...needQty].filter(([k, n]) => billed.has(k) && (billedQty.get(k) || 0) < n);
      if (short.length) { hold(spec, 'PARTIAL_QUANTITY_BILLED', short.map(([k, n]) => `${k.replace(/^~[^|]*/, 'line').replace('|', ' on ')}: ${billedQty.get(k) || 0} bin(s) already billed, ${n} to bill`).join('; ') + ' - check before billing'); continue; }
      const covered = dated.filter((l) => lineKeys(l).every((k) => billed.has(k)));
      if (covered.length === dated.length) {
        const nums = new Set(covered.flatMap((l) => lineKeys(l).flatMap((k) => billed.get(k))));
        alreadyInvoiced.push(skipRec('ALL_SERVICE_LINES_BILLED', dedup.filter((e) => nums.has(e.InvoiceNumber)))); continue;
      }
      if (covered.length) {
        // some lines are already billed: build from the rest and recalculate the fuel levy
        const coveredSet = new Set(covered);
        const kept = lines.filter((l) => !coveredSet.has(l) && String(l.ItemCode || '').trim() !== '4750');
        const base = kept.reduce((t, l) => t + Number(l.Quantity) * Number(l.UnitAmount), 0);
        const levy = spec.FuelLevyPct > 0 ? r2(base * (spec.FuelLevyPct / 100)) : 0;
        if (levy > 0) kept.push({ ItemCode: '4750', AccountCode: '4750', Description: 'Fuel levy', Quantity: 1, UnitAmount: levy });
        partial = { coveredLines: covered.map((l) => ({ ItemCode: String(l.ItemCode || '').trim(), Description: String(l.Description || '').split('\n')[0], ServiceDate: svcDatesOfLine(l)[0], Quantity: Number(l.Quantity), UnitAmount: Number(l.UnitAmount), BilledOn: [...new Set(lineKeys(l).flatMap((k) => billed.get(k)))] })),
          leftOutAmount: r2(covered.reduce((t, l) => t + Number(l.Quantity) * Number(l.UnitAmount), 0)) };
        lines = kept;
        notes.push(`${custIds[0]}: ${covered.length} service line(s) already billed on ${[...new Set(partial.coveredLines.flatMap((c) => c.BilledOn))].join(', ')} were left out ($${partial.leftOutAmount.toFixed(2)}); the invoice is built from the other lines`);
      }
    } else {
      // no dated line at all (rent only): look for the same kind of line dated inside the window
      const specCodes = new Set(spec.Invoice.LineItems.map((l) => String(l.ItemCode || '').trim()).filter(Boolean));
      const specDescs = new Set(spec.Invoice.LineItems.map((l) => normName(String(l.Description || '').split('\n')[0])));
      const sameKind = (e) => !e.hasLines || e.codes.some((c) => specCodes.has(c)) || e.descs.some((d) => specDescs.has(d));
      const inWin = (x) => x >= run.rangeStart && x <= run.rangeEnd;
      const uniq = dedup.filter((e) => sameKind(e) && inWin(e.Date));
      if (uniq.length) { alreadyInvoiced.push(skipRec('UNDATED_LINES_SAME_WINDOW', uniq)); continue; }
    }
  }
  const subTotal = r2(lines.reduce((t, l) => t + Number(l.Quantity) * Number(l.UnitAmount), 0));
  ready.push({
    idx: ready.length, SupplierCustomerID: spec.SupplierCustomerID, CustomerID: custIds[0], ContractID: contract.ContractID,
    ContactName: contact.Name, XeroContactID: contact.ContactID, ResolutionMethod: method, SubTotal: subTotal, Partial: partial,
    Invoice: { ...spec.Invoice, LineItems: lines, Contact: { ContactID: contact.ContactID } },
  });
}

// ---- review notes: informational, never blocking
const review = (built.notDue || []).map((n) => ({ CustomerID: n.CustomerID, kind: 'NOT_DUE_THIS_PERIOD', detail: n.detail }));
for (const r of rows) {
  const wt = String(r['Waste Type']).toUpperCase();
  if (wt === 'GT' || wt === 'RENT' || String(r['Item Code']) === '4700') continue;
  const f = Number(r['Frequency']); const days = String(r['Service Days'] || '').trim();
  if (/on\s*call/i.test(days) && String(r['Bill Every Run'] ?? '').toLowerCase() !== 'true') review.push({ CustomerID: r['Customer ID'], kind: 'ON_CALL_NOT_BILLED', detail: `${wt}, $${Number(r['Sale per Bin'] || 0).toFixed(2)}: on call, not on the invoice (add it if it was collected)` });
  else if (!(f > 0) || !/[A-Za-z]{2}/.test(days)) review.push({ CustomerID: r['Customer ID'], kind: 'BILLED_ONCE_PER_RUN', detail: `${wt} freq '${r['Frequency']}' day '${days || '-'}' $${r['Sale per Bin']} - no collection dates, billed once per run (legacy behaviour)` });
  else if (!Number.isInteger(f) && !/^\d{4}-\d{2}-\d{2}$/.test(String(r['Anchor Date'] || '').trim())) review.push({ CustomerID: r['Customer ID'], kind: 'FRACTIONAL_FREQUENCY', detail: `${wt} freq ${f} day '${days}' $${r['Sale per Bin']} - legacy rule: 0.5 = alternate weeks, 0.25 = once per run` });
}

return [{ json: {
  run, ready, held, alreadyInvoiced, duplicates, skipped: built.skipped, review, notes,
  counts: { services: services.length, customers: customers.length, groups: built.invoices.length, ready: ready.length, partial: ready.filter((r) => r.Partial).length, held: held.length, alreadyInvoiced: alreadyInvoiced.length, duplicates: duplicates.length, orphanServices, rentalWeeks: built.rentalWeeks },
} }];
