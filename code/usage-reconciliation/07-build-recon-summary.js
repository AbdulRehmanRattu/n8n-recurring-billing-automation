// ---- e-mail layout helpers: label and value tables, one money format, Australian dates ----
const au = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const money = (n) => { const v = Number(n || 0); return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const noun = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const INK = '#1a1a1a', MUTE = '#6b7280', LINE = '#eceef1', GOOD = '#2e7d5b', WARN = '#b26a00', BAD = '#c62828';
const toneColor = (t) => (t === 'bad' ? BAD : t === 'warn' ? WARN : t === 'ok' ? GOOD : INK);
const sectionHtml = (title) => `<p style="margin:26px 0 6px;color:#1b2a41;font-size:13px;font-weight:700;letter-spacing:0.3px;text-transform:uppercase;border-bottom:2px solid #3ea08f;padding-bottom:6px;">${esc(title)}</p>`;
// rows: [{ l: label, v: value, n: optional small line under the row, tone: 'ok' | 'warn' | 'bad', big: true }]
const kvHtml = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map((r) => {
  const edge = r.n ? '' : `border-bottom:1px solid ${LINE};`;
  return `<tr><td style="padding:9px 12px 9px 0;${edge}color:${MUTE};font-size:13px;vertical-align:top;">${esc(r.l)}</td><td align="right" style="padding:9px 0;${edge}color:${toneColor(r.tone)};font-size:${r.big ? 20 : 14}px;font-weight:${r.big ? 700 : 600};vertical-align:top;white-space:${String(r.v).length > 40 ? 'normal' : 'nowrap'};">${esc(r.v)}</td></tr>${r.n ? `<tr><td colspan="2" style="padding:0 0 9px;border-bottom:1px solid ${LINE};color:${MUTE};font-size:12px;line-height:1.45;">${esc(r.n)}</td></tr>` : ''}`;
}).join('')}</table>`;
const kvText = (rows) => rows.map((r) => `${String(r.l).length >= 38 ? String(r.l) + '  ' : String(r.l).padEnd(38)}${r.v}${r.n ? `\n  ${r.n}` : ''}`).join('\n');
// a grid with a header row: cols = [{ h: heading, align: 'left' | 'right', w: optional width in px }], rows = arrays of cells; a cell is a string or { t: text, tone, bold }
const gridHtml = (cols, rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cols.map((c) => `<td${c.w ? ` width="${c.w}"` : ''} align="${c.align || 'left'}" style="padding:7px ${c.align === 'right' ? '0 7px 10px' : '10px 7px 0'};border-bottom:1px solid #d9dde3;color:${MUTE};font-size:11px;font-weight:600;letter-spacing:0.3px;text-transform:uppercase;">${esc(c.h)}</td>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((cell, i) => { const o = typeof cell === 'object' && cell !== null ? cell : { t: cell }; const c = cols[i]; return `<td align="${c.align || 'left'}" style="padding:8px ${c.align === 'right' ? '0 8px 10px' : '10px 8px 0'};border-bottom:1px solid ${LINE};color:${toneColor(o.tone)};font-size:13px;${o.bold ? 'font-weight:600;' : ''}vertical-align:top;">${esc(o.t)}</td>`; }).join('')}</tr>`).join('')}</table>`;
const gridText = (cols, rows) => [cols.map((c) => c.h).join('  |  '), ...rows.map((r) => r.map((cell) => (typeof cell === 'object' && cell !== null ? cell.t : cell)).join('  |  '))].join('\n');
const mutedHtml = (t) => `<p style="margin:10px 0 0;color:${MUTE};font-size:12px;line-height:1.5;">${esc(t)}</p>`;
const shell = (width, accent, titleBar, body, footerHtml) => `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background-color:#f4f5f7;font-family:'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:32px 0;">
<tr><td align="center">
<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">
<tr><td style="background-color:#1b2a41;padding:26px 40px;">
<span style="color:#ffffff;font-size:19px;font-weight:600;letter-spacing:0.2px;">Demo Waste Services</span>
</td></tr>
<tr><td style="background-color:${accent};padding:10px 40px;">
<span style="color:#ffffff;font-size:13px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">${esc(titleBar)}</span>
</td></tr>
<tr><td style="padding:6px 40px 26px;">
${body}
</td></tr>
<tr><td style="background-color:#f8f9fa;padding:20px 40px;border-top:1px solid #eee;">
<p style="margin:0;color:#9ca3af;font-size:12px;line-height:1.5;">${footerHtml}</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
// One place for everything that happened: drives the summary e-mail, the audit row and any exception.
const safeFirst = (n) => { try { const f = $(n).first(); return f ? f.json : null; } catch (e) { return null; } };
const safeAll = (n) => { try { return $(n).all().map((i) => i.json); } catch (e) { return []; } };
const c = safeFirst('Compute Reconciliation') || { updates: [], review: [], alreadyApplied: [], stats: {}, counts: {}, run: safeFirst('Normalize Recon Params') || {} };
const run = c.run || {};
const px = safeFirst('Parse Update Results') || { done: [], failed: [] };
const dry = run.DryRun !== false;
const applied = dry ? [] : px.done;
const failed = dry ? [] : px.failed;
const st = c.stats || {};
const unknownSup = Object.entries(st.unknownSupplier || {}).map(([k, v]) => ({ code: 'SUPPLIER_SITE_NOT_IN_MASTER', detail: `${k} (${v} bookings) - the supplier serviced this site but the master data has no active service for it: check that it is invoiced` }));
const noSvc = Object.entries((st.noService || []).reduce((a, x) => { const k = `${x.sup} ${String(x.name).replace(/^demo\s*waste(\s*services)?\s*-?\s*/i, '')} - ${x.waste}`; a[k] = (a[k] || 0) + 1; return a; }, {})).map(([k, v]) => ({ code: 'SERVICE_NOT_IN_MASTER', detail: `${k} (${v} bookings) - the supplier serviced a waste stream the master has no row for: possible unbilled service` }));
const nameMis = Object.entries(st.nameMismatch || {}).map(([k, v]) => ({ code: 'NAME_MISMATCH', detail: `${k} (${v} bookings) - skipped, please check the supplier number` }));
const noAllow = (st.noAllowanceOrRate || []).map((x) => ({ code: 'NO_ALLOWANCE_OR_RATE', detail: `${x.CustomerID} ${x.waste}: ${x.events} weighed booking(s) but the master has no usable weight allowance / overweight rate (empty, zero or not a number) for this service - not charged` }));
const noBins = (st.weightWithoutBins || []).map((x) => ({ code: 'WEIGHT_WITHOUT_BINS', detail: `${x.CustomerID} ${x.date} ${x.waste}: the supplier recorded ${x.weight} kg but no bin serviced - not charged, please check with the supplier` }));
const amb = Object.entries((st.ambiguous || []).reduce((a, x) => { const k = `${x.sup} ${String(x.name).replace(/^demo\s*waste(\s*services)?\s*-?\s*/i, '')} - ${x.waste}${x.cont ? ' ' + x.cont : ''}`; a[k] = (a[k] || 0) + 1; return a; }, {})).map(([k, v]) => ({ code: 'SERVICE_AMBIGUOUS', detail: `${k} (${v} bookings) - the master has several services for this supplier number with different allowance / rate / price, so no overweight and no credit was worked out: please check the master data` }));
const ATTN = new Set(['EVENT_NOT_ACCOUNTED', 'REPORT_COLUMNS_MISSING', 'REPORT_DATES_UNREADABLE']);
const xeroWarn = dry ? [] : px.done.flatMap((d) => (d.warnings || []).map((w) => ({ code: 'XERO_WARNING', detail: `${d.CustomerID} ${d.InvoiceNumber}: ${w}` })));
const review = [...xeroWarn, ...(c.review || []).map((r) => ({ code: r.code, detail: `${r.CustomerID}: ${r.detail}` })), ...nameMis, ...noAllow, ...noBins, ...noSvc, ...unknownSup, ...amb].sort((a, b) => (ATTN.has(b.code) ? 1 : 0) - (ATTN.has(a.code) ? 1 : 0));
const totalOw = (dry ? c.updates : px.done.map((d) => ({ lines: d.lines }))).reduce((s, u) => s + (u.lines || []).filter((l) => (l.ItemCode || '') === '4730' || /overweight/i.test(l.Description || l.d || '')).reduce((a, l) => a + Number(l.Quantity ?? l.q) * Number(l.UnitAmount ?? l.u), 0), 0);
const totalCr = (dry ? c.updates : px.done.map((d) => ({ lines: d.lines }))).reduce((s, u) => s + (u.lines || []).filter((l) => (l.ItemCode || '') === '5001' || /service credit/i.test(l.Description || l.d || '')).reduce((a, l) => a + Number(l.Quantity ?? l.q) * Number(l.UnitAmount ?? l.u), 0), 0);
// the fuel levy raised with the overweight is shown as its own amount
const totalLevy = Math.round((dry ? c.updates : px.done).reduce((s, u) => s + Number(u.levyAdded || 0), 0) * 100) / 100;
const notAcc = (c.review || []).filter((r) => r.code === 'EVENT_NOT_ACCOUNTED');
const badReport = (c.review || []).filter((r) => r.code === 'REPORT_COLUMNS_MISSING');
const badDates = (c.review || []).filter((r) => r.code === 'REPORT_DATES_UNREADABLE');
const cutOff = (c.review || []).filter((r) => r.code === 'XERO_LIST_CUT_OFF');   // a cut-off Xero list must reach the owner
const problemCount = failed.length + notAcc.length + badReport.length + badDates.length + cutOff.length;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const dmy = (iso) => au(iso);
const wlabel = run.RunType === 'W1' ? 'Invoice 1' : 'Invoice 2';
const period = `${longDate(run.rangeStart)} to ${longDate(run.rangeEnd)}`;
const CODE_WORDS = { DRAFT_SHARED: 'Draft claimed by two customers, nothing written', REPORT_COLUMNS_MISSING: 'ATTENTION: supplier report format changed, no overweight worked out', REPORT_DATES_UNREADABLE: 'ATTENTION: dates in the supplier report could not be read', SERVICE_AMBIGUOUS: 'Several services match, nothing worked out, check the master data', EVENT_NOT_ACCOUNTED: 'ATTENTION: overweight neither written nor listed, check by hand', WEIGHT_WITHOUT_BINS: 'Weight without a bin serviced, not charged', DRAFT_LINES_UNKNOWN: 'Draft lines not readable, nothing written', DRAFT_TAX_MODE: 'Draft is not ex-GST, nothing written', DRAFT_CUSTOMER_MISMATCH: 'Draft does not match the customer, nothing written', DRAFT_BODY_MISMATCH: 'Update could not be built, nothing written', RUN_NOT_IN_LEDGER: 'Draft invoices of this period are not created yet', CUSTOMER_ERROR: 'Customer could not be processed, nothing written', DRAFT_ALREADY_SAVED: 'Draft already saved, left for you', DRAFT_STATE_UNKNOWN: 'Draft state unknown, left for you', SERVICE_CREDIT_FOR_REVIEW: 'Service credits: please decide', OVERWEIGHT_PREVIOUS_WINDOW: 'Overweight of the previous period, please decide', OVERWEIGHT_NO_HISTORY: 'Overweight never billed to this customer, please decide', OVERWEIGHT_LINE_INVALID: 'Overweight line invalid, not written', NO_DRAFT_INVOICE: 'No draft invoice yet, picked up on a later run', INVOICE_NOT_DRAFT: 'Invoice already approved, events left for you', SEVERAL_DRAFT_INVOICES: 'More than one draft, please check', NO_ALLOWANCE_OR_RATE: 'No weight allowance or rate set', NAME_MISMATCH: 'Name does not match', SERVICE_NOT_IN_MASTER: 'Service not in the master data', SUPPLIER_SITE_NOT_IN_MASTER: 'No active service for this site', OVERWEIGHT_NEEDS_OK: 'Overweight on a Dry Mixed bin, please confirm', XERO_WARNING: 'Xero warning', OWNER_UNCERTAIN: 'Several sites share this name, not written, please decide', OVERWEIGHT_CHANGED: 'Weight on the invoice differs from the supplier, please decide', OVERWEIGHT_NOT_IN_REPORT: 'Weight on the draft is no longer in the supplier report, please decide', SUPPLIER_DUPLICATE_ROW: 'Same overweight booking twice, counted once, please check with the supplier', XERO_LIST_CUT_OFF: 'ATTENTION: Xero invoice list cut off, nothing reconciled', FUEL_LEVY_NOT_ADJUSTED: 'Fuel levy not adjusted for the new line' };
// the texts written by the calculation step are made readable here only (the stored review list is unchanged)
const readable = (s) => String(s ?? '')
  .replace(/the reviewer decides credits case by case/g, 'please decide each one')
  .replace(/the reviewer decides/g, 'please decide')
  .replace(/the reviewer checks it with the supplier/g, 'please check it with the supplier')
  .replace(/\(someone is working on it, or an earlier automatic update\)/g, '(somebody is working on it, or an earlier automatic update changed it)')
  .replace(/\bfor review\b/g, 'for you')
  .replace(/\bthe reviewer\b/g, 'you')
  .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1');
const noDraftCount = (c.review || []).filter((r) => r.code === 'NO_DRAFT_INVOICE').length;
const nLines = (dry ? c.updates : px.done).reduce((n, u) => n + (u.lines || []).length, 0);
const startDay = run.RunType === 'W1' ? 13 : 27;
const waitPlain = run.AutoApplyRequested === true && run.AutoApply !== true ? (run.ApplyPaused === true ? ` The automatic update is paused until ${longDate(run.ApplyPausedUntil)}.` : ` The automatic update starts on the ${startDay}th, the day after the invoice run.`) : '';
const creditN = (c.counts && c.counts.creditsHeld) || 0;
const levyWords = totalLevy ? ` plus ${money(totalLevy)} fuel levy` : '';
const headline = dry
  ? `Preview only, nothing was changed${c.updates.length ? `: ${noun(c.updates.length, 'draft invoice', 'draft invoices')} would get ${noun(nLines, 'overweight line', 'overweight lines')} (${money(totalOw)}${levyWords})` : ''}.${waitPlain}`
  : (px.done.length === 0 && failed.length === 0
    ? (badReport.length || badDates.length ? 'Nothing was changed: the supplier report could not be read completely, so check the overweight by hand.' : 'No draft invoice needed a change.')
    : `${noun(px.done.length, 'draft invoice', 'draft invoices')} updated with ${noun(nLines, 'overweight line', 'overweight lines')} (${money(totalOw)}${levyWords})${failed.length ? `, ${failed.length} failed` : ''}.`);
const anyLines = (dry ? c.updates : px.done).length > 0;
const kgNote = 'Check each overweight line: kg = supplier weight less the contracted allowance. Bins the supplier does not weigh get no line. Edit the existing line, do not add a second one for the same date.';
const ctl = st.control || null;
// 'written' is counted before the Xero call: after a rejected update those lines are shown as not written
const failedLines = dry ? 0 : failed.reduce((n, f) => n + ((((c.updates || []).find((u) => u.CustomerID === f.CustomerID)) || {}).lines || []).length, 0);
const firstOw = (dry ? c.updates : px.done).filter((u) => u.firstOverweight).map((u) => `${u.CustomerID} ${u.InvoiceNumber}`);
const dayNote = st.reportDayRows ? `Bookings of ${dmy(run.AsOfDate)} (${st.reportDayRows} rows) are not final until tomorrow and were not looked at.` : '';
const title = `Overweight and service credits, ${au(run.rangeStart)} to ${au(run.rangeEnd)}`;
const supplier = c.supplier || null;
const supplierOver = supplier ? supplier.overcharge : [], supplierServed = supplier ? supplier.overServiced : [], supplierBins = supplier ? supplier.binMismatch : [];
const supplierIssues = supplierOver.length + supplierServed.length + supplierBins.length;
const supplierLine = supplier ? `Supplier check (${au(supplier.from)} to ${au(supplier.asOf)}): ${supplier.bookingsChecked} bookings checked, ${noun(supplierOver.length, 'rate issue', 'rate issues')} worth ${money(supplier.overchargeTotal)}, ${supplierServed.length} over-serviced, ${noun(supplierBins.length, 'bin-count difference', 'bin-count differences')}` : '';
const daily = run.Daily === true;

// ---------------------------------------------------------------- display
const names = new Map(safeAll('Supabase - Get Active Customers').filter((x) => x && x.CustomerID).map((x) => [x.CustomerID, x.SiteName || '']));
const who = (id) => (id && id !== '(all)' ? `${id} ${names.get(id) || ''}`.trim() : '');
const lineText = (l) => String(l.Description || l.d || '').replace(/\s*\n\s*/g, ' / ');
const lineCols = [{ h: 'Customer' }, { h: 'Invoice', w: 90 }, { h: 'Line' }, { h: 'Amount', align: 'right', w: 80 }];
const lineRows = (dry ? c.updates : px.done).flatMap((u) => [...(u.lines || []).map((l) => [who(u.CustomerID), u.InvoiceNumber || '', readable(lineText(l)), money(Number(l.Quantity ?? l.q) * Number(l.UnitAmount ?? l.u))]),
  ...(Number(u.levyAdded) ? [[who(u.CustomerID), u.InvoiceNumber || '', 'Fuel levy line raised for the new lines', money(u.levyAdded)]] : [])]);
const waiting = [];
const plural = (n, w) => noun(Number(n), w, w + 's');
const siteOf = (sup, name) => `${String(name || '').replace(/^demo\s*waste(\s*services)?\s*-?\s*/i, '').trim() || 'Demo Waste Services'} (${sup})`;
const group = (list, key) => [...(list || []).reduce((a, x) => a.set(key(x), [...(a.get(key(x)) || []), x]), new Map()).values()];
const row = (who2, label, detail, tone) => [who2, { t: label, bold: true, tone: tone || '' }, detail];
// rows the calculation step raised about one customer or the whole report, ATTENTION rows first
const fromCalc = (c.review || []).map((r) => {
  const id = r.CustomerID, code = r.code, d = String(r.detail || '');
  if (code === 'RUN_NOT_IN_LEDGER') {
    const list = (d.split('written on the apply day: ')[1] || '').split(', ').map((x) => x.match(/^(ID\d{3}) (\d{4}-\d{2}-\d{2}) ([\d.]+) kg/)).filter(Boolean);
    for (const x of list) waiting.push({ id: x[1], date: x[2], kg: x[3] });
    return row('', CODE_WORDS[code], list.length ? `${plural(list.length, 'overweight event')} wait for the drafts (listed below) and are written on the apply day.` : readable(d));
  }
  const w = d.match(/^(\d{4}-\d{2}-\d{2}): ([\d.]+) kg of overweight is on the invoice but the supplier now reports ([\d.]+) kg \(difference ([+-]?[\d.]+) kg\)/);
  if (code === 'OVERWEIGHT_CHANGED' && w) return row(who(id), 'Weight differs from the supplier', `${au(w[1])}: invoice ${w[2]} kg, supplier ${w[3]} kg (${w[4]} kg)`);
  return row(who(id), CODE_WORDS[code] || code, readable(d), ATTN.has(code) ? 'bad' : '');
}).sort((a, b) => (b[1].tone === 'bad' ? 1 : 0) - (a[1].tone === 'bad' ? 1 : 0));
const checkRows = [
  ...(dry ? [] : px.done.flatMap((d) => (d.warnings || []).map((w) => row(who(d.CustomerID), 'Xero warning', `${d.InvoiceNumber}: ${readable(w)}`, 'warn')))),
  ...fromCalc,
  ...Object.entries(st.nameMismatch || {}).map(([k, v]) => row(k, 'Name does not match the supplier number', `${plural(v, 'booking')} skipped`)),
  ...(st.noAllowanceOrRate || []).map((x) => row(who(x.CustomerID), 'No weight allowance or rate', `${x.waste}: ${plural(x.events, 'weighed booking')}, not charged`)),
  ...(st.weightWithoutBins || []).map((x) => row(who(x.CustomerID), 'Weight but no bin serviced', `${au(x.date)} ${x.waste}: ${x.weight} kg, not charged, please check with the supplier`)),
  ...group(st.noService, (x) => `${x.sup}|${x.waste}`).map((g) => row(siteOf(g[0].sup, g[0].name), 'Waste stream not in the master data', `${g[0].waste}: ${plural(g.length, 'booking')}, possibly not invoiced`)),
  ...Object.entries(st.unknownSupplier || {}).map(([k, v]) => { const m = k.match(/^(\S+) (.*)$/); return row(m ? siteOf(m[1], m[2]) : k, 'No active service for this site', `${plural(v, 'booking')}, check it is invoiced`); }),
  ...group(st.ambiguous, (x) => `${x.sup}|${x.waste}|${x.cont}`).map((g) => row(siteOf(g[0].sup, g[0].name), 'Several services match', `${g[0].waste}${g[0].cont ? ' ' + g[0].cont : ''}: ${plural(g.length, 'booking')}, nothing worked out, check the master data`)),
];
const waitingBy = [...waiting.reduce((a, x) => a.set(x.id, [...(a.get(x.id) || []), x]), new Map())].map(([id, list]) => [who(id), list.map((x) => `${au(x.date).slice(0, 5)} ${x.kg} kg`).join('  ·  ')]);
const checkCols = [{ h: 'Customer / site', w: 170 }, { h: 'What', w: 170 }, { h: 'Detail' }];
const periodRows = [
  { l: dry ? 'Draft invoices that would be updated' : 'Draft invoices updated', v: String(dry ? c.updates.length : px.done.length) },
  { l: dry ? 'Overweight to be added' : 'Overweight added', v: money(totalOw) },
  ...(totalLevy ? [{ l: 'Fuel levy on the overweight', v: money(totalLevy) }] : []),
  ...(totalCr ? [{ l: 'Service credits', v: money(totalCr) }] : []),
  ...(creditN ? [{ l: 'Service credits to decide', v: noun(creditN, 'customer', 'customers'), tone: 'warn' }] : []),
  { l: 'Supplier issues to raise', v: String(supplierIssues), tone: supplierIssues ? 'warn' : 'ok' },
];
const ctlRows = ctl ? [
  { l: 'Events in the supplier report', v: String(ctl.overweightEvents) },
  { l: dry ? 'To be written' : 'Written', v: String(ctl.written - failedLines) },
  { l: 'Already on an invoice', v: String(ctl.alreadyOnInvoice) },
  ...(ctl.waitingForDrafts ? [{ l: 'Waiting for the draft invoices', v: String(ctl.waitingForDrafts) }] : []),
  { l: 'For you to check', v: String(ctl.listedForReview), tone: ctl.listedForReview ? 'warn' : '' },
  ...(failedLines ? [{ l: 'Not written, Xero rejected the update', v: String(failedLines), tone: 'bad' }] : []),
  ...(ctl.notAccounted ? [{ l: 'Not accounted for, check by hand', v: String(ctl.notAccounted), tone: 'bad' }] : []),
] : [];
const ctlNote = ctl && (badReport.length || badDates.length) ? 'Not reliable today: the report could not be read completely (see below).' : (ctl && !ctl.notAccounted && !failedLines ? 'Every event is in one of these rows.' : '');
const overCols = [{ h: 'Site' }, { h: 'Waste', w: 90 }, { h: 'Supplier / contract', w: 120 }, { h: 'Bookings', align: 'right', w: 60 }, { h: 'Over', align: 'right', w: 70 }];
const servedCols = [{ h: 'Site' }, { h: 'Waste', w: 70 }, { h: 'Date', w: 90 }, { h: 'Scheduled', align: 'right', w: 70 }, { h: 'Serviced', align: 'right', w: 70 }];
const binCols = [{ h: 'Site' }, { h: 'Waste', w: 70 }, { h: 'Master', align: 'right', w: 60 }, { h: 'Supplier', align: 'right', w: 60 }, { h: 'Days', align: 'right', w: 60 }];
const banner = cutOff.length ? 'Attention: Xero invoice list cut off, nothing reconciled'
  : (notAcc.length || badReport.length || badDates.length) ? 'Attention: check the overweight by hand'
  : daily ? (dry ? 'Daily supplier check: nothing was changed' : (px.done.length === 0 && failed.length === 0 ? 'Daily supplier check: no draft needed a change' : 'Daily supplier check: draft invoices updated'))
  : (dry ? 'Preview: nothing was changed' : 'Draft invoices updated');
const accent = (cutOff.length || notAcc.length || badReport.length || badDates.length) ? '#c62828' : (failed.length ? '#e08e0b' : '#3ea08f');
const moreNote = checkRows.length > 60 ? mutedHtml(`and ${checkRows.length - 60} more rows (see the text version of this e-mail)`) : '';
const body = [
  `<p style="margin:22px 0 4px;color:#1b2a41;font-size:16px;font-weight:700;">${esc(title)}</p><p style="margin:0;color:#3d3d3d;font-size:14px;line-height:1.55;">${esc(headline)}</p>`,
  sectionHtml('This period'), kvHtml(periodRows),
  ctl ? sectionHtml('Overweight events') + kvHtml(ctlRows) + (ctlNote ? mutedHtml(ctlNote) : '') : '',
  lineRows.length ? sectionHtml(dry ? 'Lines that would be added' : 'Lines added') + gridHtml(lineCols, lineRows) + mutedHtml(kgNote) : '',
  firstOw.length ? mutedHtml(`First overweight line for: ${firstOw.join(', ')}. Please check they are wanted.`) : '',
  failed.length ? sectionHtml('Xero rejected the update') + gridHtml([{ h: 'Customer' }, { h: 'Invoice', w: 90 }, { h: 'Reason' }], failed.map((f) => [who(f.CustomerID), f.InvoiceNumber || '', f.error])) : '',
  checkRows.length ? sectionHtml('Please check') + gridHtml(checkCols, checkRows.slice(0, 60)) + moreNote + mutedHtml('Nothing was changed for these rows.') : '',
  waitingBy.length ? sectionHtml('Waiting for the draft invoices') + gridHtml([{ h: 'Customer', w: 220 }, { h: 'Overweight by service date' }], waitingBy) : '',
  supplierOver.length ? sectionHtml('Raise with the supplier: charged above the contract rate') + gridHtml(overCols, supplierOver.slice(0, 40).map((e) => [`${e.CustomerID} ${e.site}`, `${e.waste} ${e.litres || ''}L`, `${money(e.unitCharged)} / ${money(e.unitContract)}`, String(e.bookings), money(e.over)])) : '',
  supplierServed.length ? sectionHtml('Raise with the supplier: more bins serviced than scheduled') + gridHtml(servedCols, supplierServed.slice(0, 30).map((e) => [`${e.CustomerID} ${e.site}`, e.waste, readable(e.date), String(e.sched), String(e.served)])) : '',
  supplierBins.length ? sectionHtml('Bin numbers differ from the master') + gridHtml(binCols, supplierBins.slice(0, 30).map((e) => [`${e.CustomerID} ${e.site}`, e.waste, String(e.masterBins), String(e.supplierBins), String(e.dates.length)])) + mutedHtml('Either the master data or the supplier schedule needs correcting.') : '',
  mutedHtml(`Only drafts nobody has saved since the system created them are changed, once each. Lines already on an invoice are skipped. Service credits are never written. You review, correct and send the invoices in Xero.`),
  supplierLine ? mutedHtml(supplierLine) : '',
  c.alreadyApplied && c.alreadyApplied.length ? mutedHtml(`${noun(c.alreadyApplied.length, 'event', 'events')} already on an invoice and skipped.`) : '',
].join('');
const html = shell(680, accent, banner, body, `Demo Waste Services Accounts &middot; Daily check of the supplier report: ${esc(noun(Number(st.reportRows || 0), 'row', 'rows'))} read, ${esc(st.inScope)} in this invoice period.${dayNote ? ' ' + esc(dayNote) : ''}`);
const text = [
  title, headline,
  '', 'THIS PERIOD', kvText(periodRows),
  ...(ctl ? ['', 'OVERWEIGHT EVENTS', kvText(ctlRows), ctlNote] : []),
  ...(lineRows.length ? ['', dry ? 'LINES THAT WOULD BE ADDED' : 'LINES ADDED', gridText(lineCols, lineRows), kgNote] : []),
  ...(firstOw.length ? [`First overweight line for: ${firstOw.join(', ')}.`] : []),
  ...(failed.length ? ['', 'XERO REJECTED', ...failed.map((f) => `${f.CustomerID} ${f.InvoiceNumber}: ${f.error}`)] : []),
  ...(review.length ? ['', 'PLEASE CHECK', ...review.map((r) => `${CODE_WORDS[r.code] || r.code}: ${readable(r.detail)}`)] : []),
  ...(supplier ? ['', supplierLine, ...supplierOver.map((e) => `Supplier rate ${e.CustomerID} ${e.site} ${e.waste}: ${money(e.unitCharged)} vs ${money(e.unitContract)} x${e.bookings} = ${money(e.over)}`), ...supplierServed.map((e) => `Supplier over-serviced ${e.CustomerID} ${e.site} ${readable(e.date)}: scheduled ${e.sched}, serviced ${e.served}`)] : []),
  ...(dayNote ? ['', dayNote] : []),
].filter((x) => x !== undefined && x !== null).join('\n');
return [{ json: {
  ClientID: run.ClientID, RunType: run.RunType, rangeStart: run.rangeStart, rangeEnd: run.rangeEnd, AsOfDate: run.AsOfDate, DryRun: dry, OnlyCustomerIDs: run.OnlyCustomerIDs || [],
  counts: { supplierRateIssues: supplierOver.length, supplierOverServiced: supplierServed.length, supplierBinDiffs: supplierBins.length, supplierOverchargeTotal: supplier ? supplier.overchargeTotal : 0, updatesPlanned: c.updates.length, overweightEvents: c.counts.overweightEvents || 0, overweightWritten: ctl ? ctl.written - failedLines : 0, overweightListed: ctl ? ctl.listedForReview : 0, notAccounted: notAcc.length, reportColumnsMissing: badReport.length, creditEvents: c.counts.creditEvents || 0, applied: px.done.length, failed: failed.length, alreadyApplied: (c.alreadyApplied || []).length, review: review.length, xeroWarnings: xeroWarn.length, overweightAmount: Math.round(totalOw * 100) / 100, fuelLevyAdded: totalLevy, creditAmount: Math.round(totalCr * 100) / 100 },
  problemCount, problemSeverity: problemCount ? 'CRITICAL' : 'INFO', headline, EmailSubject: (cutOff.length ? 'XERO LIST CUT OFF, NOTHING RECONCILED: ' : '') + (badReport.length ? 'REPORT NOT READABLE (columns missing): ' : '') + (badDates.length ? 'REPORT DATES NOT READABLE: ' : '') + (notAcc.length ? `NOT ACCOUNTED (${notAcc.length} overweight event(s)): ` : '') + (daily ? (dry ? `Daily supplier check ${dmy(run.AsOfDate)}: preview, ${noun(c.updates.length, 'invoice', 'invoices')} would be updated, ${noun(supplierIssues, 'supplier issue', 'supplier issues')} to review` : (px.done.length === 0 && failed.length === 0 ? `Daily supplier check ${dmy(run.AsOfDate)}: no draft invoice changed, ${noun(supplierIssues, 'supplier issue', 'supplier issues')} to review` : `Daily supplier check ${dmy(run.AsOfDate)}: ${noun(px.done.length, 'draft invoice', 'draft invoices')} updated (overweight ${money(totalOw)}${levyWords})${failed.length ? `, ${failed.length} FAILED` : ''}, ${noun(supplierIssues, 'supplier issue', 'supplier issues')} to review`)) : `${dry ? '[PREVIEW] ' : ''}Overweight check ${dmy(run.rangeStart)} to ${dmy(run.rangeEnd)}: ${headline.slice(0, 120)}`), EmailHtml: html, EmailBody: text,
  AuditMessage: `P3 reconcile ${run.RunType} ${run.rangeStart}..${run.rangeEnd}: ${headline}`,
  problemMessage: `Overweight and credit check ${dmy(run.rangeStart)} to ${dmy(run.rangeEnd)}: ` + (cutOff.length ? cutOff.map((r) => r.detail).join('; ') + ' ' : '') + (failed.length ? `${failed.length} invoice update(s) rejected by Xero. ` + failed.map((f) => `${f.CustomerID} ${f.InvoiceNumber}: ${f.error}`).slice(0, 10).join('; ') + ' ' : '') + (notAcc.length ? `${notAcc.length} overweight event(s) neither written nor listed (control total): ` + notAcc.map((r) => `${r.CustomerID} ${r.detail}`).slice(0, 10).join('; ') : '') + (badReport.length ? ` supplier report columns missing: ${badReport.map((r) => r.detail).join('; ').slice(0, 300)}` : '') + (badDates.length ? ` ${badDates.map((r) => r.detail).join('; ').slice(0, 300)}` : ''),
  problemPayload: { failed, notAccounted: notAcc }, planned: dry ? c.updates : undefined, applied: px.done, failed, review, alreadyApplied: c.alreadyApplied || [],
} }];
