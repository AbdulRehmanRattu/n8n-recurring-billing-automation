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
// Everything that happened in this run, in one place: drives the summary e-mail, the audit row and any exception.
const safeFirst = (n) => { try { const f = $(n).first(); return f ? f.json : null; } catch (e) { return null; } };
const safeAll = (n) => { try { return $(n).all().map((i) => i.json); } catch (e) { return []; } };
const b = safeFirst('Build Invoices (Legacy Parity)') || {};
const run = b.run || safeFirst('Normalize Run Params') || {};
const gs = safeFirst('Collect GS-20 Results') || { passed: [], gsHeld: [], gsWarnings: [] };
const px = safeFirst('Parse Xero Results') || { created: [], failed: [] };
const dbRes = safeAll('Create CUSTOMER_INVOICES Row');

const created = px.created || [];
const dbFailed = [];
created.forEach((c, i) => { const r = dbRes[i]; if (r && r.error) dbFailed.push({ ...c, error: String(r.error.message || r.error).slice(0, 300) }); });
const held = [...(b.held || []), ...(gs.gsHeld || [])];
const failed = px.failed || [];
const already = b.alreadyInvoiced || [];
const duplicates = b.duplicates || [];                                   // the same item and service date billed on two invoices of one customer
const partials = (b.ready || []).filter((r) => r.Partial);              // invoices built without lines that were already billed on another invoice
const review = b.review || [];
// rows skipped for missing data are shown in the e-mail, not only kept in the output
const notInvoiced = (Array.isArray(b.skipped) ? b.skipped : []).filter((s) => s && typeof s === 'object' && s.reason !== 'GREASE_TRAP_EXCLUDED').map((s) => ({ ...s, reason: String(s.reason || 'UNKNOWN_REASON').replace(/\s+/g, ' ').slice(0, 60), niId: String(s.CustomerID || s.SupplierCustomerID || '?').replace(/\s+/g, ' ').slice(0, 40) }));
const totalExGst = Math.round(created.reduce((s, c) => s + Number(c.SubTotal || 0), 0) * 100) / 100;
// a skipped customer or a double-billed line is never silent
const problemCount = held.length + failed.length + dbFailed.length + already.length + duplicates.length + notInvoiced.length;
const problemSeverity = failed.length || dbFailed.length ? 'CRITICAL' : (held.length || already.length || duplicates.length || notInvoiced.length ? 'WARNING' : 'INFO');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const wlabel = run.RunType === 'W1' ? 'Invoice 1' : 'Invoice 2';
const period = `${longDate(run.rangeStart)} to ${longDate(run.rangeEnd)}`;
const dry = run.DryRun === true;
const title = `${dry ? '[DRY RUN] ' : ''}Fortnightly invoicing: ${wlabel}, ${period}`;
const headline = dry
  ? `Dry run: ${(b.ready || []).length} invoice(s) would be created (${partials.length} without already billed lines), ${held.length} held, ${already.length} already invoiced, ${duplicates.length} double billed line(s)`
  : `${created.length} draft invoice${created.length === 1 ? '' : 's'} ready for review (${money(totalExGst)} excluding GST)${problemCount ? `, ${problemCount} need${problemCount === 1 ? 's' : ''} attention` : ''}`;

// ---------------------------------------------------------------- display
const WORDS = { AMBIGUOUS_CONTACT: 'More than one Xero contact matches', CONTACT_NAME_MISMATCH: 'Xero contact name does not match', LINE_WITHOUT_ACCOUNT: 'A line has no sales account',
  MISSING_OR_ZERO_PRICE: 'A price is missing or zero', NO_ACTIVE_CONTRACT: 'No active contract', NO_XERO_CONTACT: 'No Xero contact for the supplier number', PARTIAL_QUANTITY_BILLED: 'Some bins are already billed',
  SUPPLIER_ID_SHARED_BY_CUSTOMERS: 'Supplier number used by two customers', GS20_CRITICAL: 'Data check failed', BILLED_ONCE_PER_RUN: 'No fixed day, billed once', FRACTIONAL_FREQUENCY: 'Pickup date needed',
  ON_CALL_NOT_BILLED: 'On call, not billed', NOT_DUE_THIS_PERIOD: 'Not due this period', NO_BILLABLE_LINES: 'No billable lines', NO_SUPPLIER_CUSTOMER_ID: 'No supplier customer number', XERO_ERROR: 'Rejected by Xero' };
const word = (c) => WORDS[c] || String(c || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase());
const readable = (s) => String(s ?? '').replace(/ \(legacy behaviour\)/g, '').replace(/ - legacy rule: 0\.5 = alternate weeks, 0\.25 = once per run/g, '')
  .replace(/No active CONTRACT_MASTER row/g, 'No active contract').replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1');
const names = new Map([...safeAll('Supabase - Get Active Customers').filter((x) => x && x.CustomerID).map((x) => [x.CustomerID, x.SiteName || '']), ...(b.ready || []).map((r) => [r.CustomerID, r.ContactName])]);
const who = (id, name) => `${id || ''} ${name || names.get(id) || ''}`.trim();
const reviewDetail = (r) => {
  let m = String(r.detail).match(/^(\S+) freq '(.*?)' day '(.*?)' \$([\d.]+) - no collection dates/);
  if (m) return `${m[1]}, ${money(m[4])}: no fixed collection day`;
  m = String(r.detail).match(/^(\S+) freq ([\d.]+) day '(.*?)' \$([\d.]+)/);
  if (m) return `${m[1]}, ${money(m[4])}, ${m[3]}: ${Number(m[2]) === 0.5 ? 'fortnightly' : Number(m[2]) === 0.25 ? 'monthly' : 'frequency ' + m[2]}, no pickup date on file`;
  return readable(r.detail);
};
const section = (name, cols, rows, note) => (rows.length ? sectionHtml(`${name} (${rows.length})`) + gridHtml(cols, rows.slice(0, 100)) + (rows.length > 100 ? mutedHtml(`and ${rows.length - 100} more`) : '') + (note ? mutedHtml(note) : '') : '');
const heldRows = held.map((h) => [who((h.CustomerIDs || []).join(', '), h.ContactName), { t: word(h.code), bold: true }, readable(h.detail)]);
const failedRows = failed.map((f) => [who(f.CustomerID, f.ContactName), String(f.error)]);
const dbRows = dbFailed.map((f) => [who(f.CustomerID, f.ContactName), f.XeroInvoiceNumber || '', String(f.error)]);
const alreadyRows = already.map((a) => [who(a.CustomerID, a.ContactName), (a.existing || []).map((e) => `${e.InvoiceNumber} (${String(e.Status || '').toLowerCase()})`).join(', ') || word(a.reason), money(a.expectedSubTotal)]);
const partialRows = partials.map((r) => [who(r.CustomerID, r.ContactName), readable(r.Partial.coveredLines.map((c) => `${c.ServiceDate} on ${c.BilledOn.join('/')}`).join('; ')), money(r.Partial.leftOutAmount)]);
const dupRows = duplicates.map((d) => [who(d.CustomerID, d.ContactName), readable(`${d.ItemCode} ${d.ServiceDate}`), d.Invoices.map((i) => `${i.InvoiceNumber} (${String(i.Status || '').toLowerCase()})`).join(' + ')]);
const niRows = notInvoiced.map((s) => [who(s.niId), s.wasteType || '', word(s.reason)]);
const reviewRows = review.map((r) => [who(r.CustomerID), word(r.kind), reviewDetail(r)]);
const createdRows = created.map((c) => [who(c.CustomerID, c.ContactName), c.XeroInvoiceNumber || '', money(c.SubTotal)]);
const summaryRows = [
  { l: dry ? 'Draft invoices that would be created' : 'Draft invoices created', v: String(dry ? (b.ready || []).length : created.length) },
  { l: 'Total excluding GST', v: money(dry ? (b.ready || []).reduce((t, r) => t + Number(r.SubTotal || 0), 0) : totalExGst) },
  { l: 'Items needing your attention', v: String(problemCount), tone: problemCount ? 'bad' : 'ok' },
];
const C3 = (a, b2, c, cw) => [{ h: a }, { h: b2, w: cw || 180 }, { h: c, align: 'right', w: 90 }];
const body = [
  `<p style="margin:22px 0 4px;color:#1b2a41;font-size:16px;font-weight:700;">${esc(title)}</p><p style="margin:0;color:#3d3d3d;font-size:14px;line-height:1.55;">${esc(headline)}</p>`,
  sectionHtml('Summary'), kvHtml(summaryRows), mutedHtml('Every invoice is a draft in Xero for your review. Nothing is sent to customers.'),
  section('Held: please decide', [{ h: 'Customer', w: 180 }, { h: 'Why', w: 160 }, { h: 'Detail' }], heldRows),
  section('Rejected by Xero', [{ h: 'Customer', w: 200 }, { h: 'Reason' }], failedRows),
  section('In Xero but not recorded by the system', [{ h: 'Customer' }, { h: 'Invoice', w: 90 }, { h: 'Error' }], dbRows),
  section('Not created: everything is already billed', C3('Customer', 'Existing invoice', 'Expected'), alreadyRows, 'Check these: the expected amount is shown.'),
  section('Billed twice', [{ h: 'Customer' }, { h: 'Item and service date', w: 170 }, { h: 'On invoices', w: 200 }], dupRows),
  section('Not invoiced: check the master data', [{ h: 'Customer' }, { h: 'Waste', w: 80 }, { h: 'Why', w: 220 }], niRows),
  section('Left out, already on an earlier invoice', C3('Customer', 'Service dates', 'Left out'), partialRows),
  section('Billing notes', [{ h: 'Customer', w: 190 }, { h: 'What', w: 150 }, { h: 'Detail' }], reviewRows),
  section('Draft invoices', C3('Customer', 'Invoice', 'Ex GST', 110), createdRows),
].join('');
const html = shell(680, problemCount ? '#e08e0b' : '#3ea08f', dry ? 'Dry run: nothing was created' : 'Customer invoicing run', body, `Demo Waste Services Accounts &middot; Fortnightly invoicing report for ${esc(period)}.`);
const textRows = (name, rows) => (rows.length ? ['', `${name.toUpperCase()} (${rows.length})`, ...rows.map((r) => r.map((x) => (x && typeof x === 'object' ? x.t : x)).join(' | '))] : []);
const text = [title, headline, '', kvText(summaryRows),
  ...textRows('Held: please decide', heldRows), ...textRows('Rejected by Xero', failedRows), ...textRows('In Xero but not recorded by the system', dbRows),
  ...textRows('Not created, already billed', alreadyRows), ...textRows('Billed twice', dupRows), ...textRows('Not invoiced', niRows), ...textRows('Left out, already billed', partialRows),
  ...textRows('Billing notes', reviewRows), ...textRows('Draft invoices', createdRows)].join('\n');
return [{ json: {
  ClientID: run.ClientID, RunType: run.RunType, rangeStart: run.rangeStart, rangeEnd: run.rangeEnd, AsOfDate: run.AsOfDate, DryRun: dry, Force: run.Force === true, RentWeeks: run.RentWeeks === undefined ? 'LEGACY' : run.RentWeeks, OnlyCustomerIDs: run.OnlyCustomerIDs || [],
  counts: { created: created.length, held: held.length, failed: failed.length, dbFailed: dbFailed.length, alreadyInvoiced: already.length, duplicates: duplicates.length, notInvoiced: notInvoiced.length, partial: partials.length, wouldCreate: (b.ready || []).length, review: review.length, totalExGst },
  problemCount, problemSeverity, headline, EmailSubject: `${dry ? '[DRY RUN] ' : ''}Fortnightly invoices (${wlabel}, ${period}): ${headline}`, EmailHtml: html, EmailBody: text,
  AuditMessage: `P3 ${run.RunType} ${run.rangeStart}..${run.rangeEnd}: ${headline}`,
  problemMessage: `Fortnightly invoicing (${wlabel}, ${period}) needs a look: ${[
    held.length && `${held.length} held for a decision`,
    failed.length && `${failed.length} rejected by Xero`,
    dbFailed.length && `${dbFailed.length} in Xero but not recorded by the system`,
    already.length && `${already.length} not created because already billed`,
    duplicates.length && `${duplicates.length} line(s) billed twice`,
    notInvoiced.length && `${notInvoiced.length} not invoiced`,
  ].filter(Boolean).join(', ') || 'see the summary'}. The invoicing summary e-mail lists each one.`,
  problemPayload: { held, failed, dbFailed, alreadyInvoiced: already, duplicates, ...(notInvoiced.length ? { notInvoiced } : {}) },
  created, held, failed, dbFailed, alreadyInvoiced: already, duplicates, notInvoiced, partials: partials.map((r) => ({ CustomerID: r.CustomerID, ContactName: r.ContactName, SubTotal: r.SubTotal, ...r.Partial })), review, skipped: b.skipped || [], notes: b.notes || [], gs20Warnings: gs.gsWarnings || [],
  preview: dry ? (b.ready || []) : undefined,
} }];
