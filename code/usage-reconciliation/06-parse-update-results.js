const c = $('Compute Reconciliation').first().json;
const batches = $('Batch Updates').all().map((i) => i.json);
const resp = $input.all().map((i) => i.json);
const byCust = new Map(c.updates.map((u) => [u.CustomerID, u]));
const done = [], failed = [];
const NO_ANSWER = ' - Xero gave no usable answer for this batch: check in the draft whether the lines were saved (a later run does not repeat lines that are already there)';
const norm = (s) => String(s ?? '').replace(/\r\n/g, '\n').trim();
const num = (x) => Number(x);
batches.forEach((b, bi) => {
  const r = resp[bi] || {};
  const list = Array.isArray(r.Invoices) ? r.Invoices : null;
  if (!list || list.length !== b.customerIds.length) {
    const err = (r.error && (r.error.message || JSON.stringify(r.error))) || r.message || `Xero returned ${list ? list.length : 'no'} invoices for a batch of ${b.customerIds.length}`;
    for (const cid of b.customerIds) failed.push({ CustomerID: cid, InvoiceNumber: byCust.get(cid).InvoiceNumber, error: String(err).slice(0, 240) + NO_ANSWER });
    return;
  }
  // each answer belongs to the update with the same InvoiceID; only an answer without a usable id is matched by position
  const sentById = new Map(b.customerIds.map((cid) => [byCust.get(cid).InvoiceID, byCust.get(cid)]));
  const seen = new Set();
  list.forEach((inv, k) => {
    const byPos = byCust.get(b.customerIds[k]);
    const u = (inv && inv.InvoiceID && sentById.get(inv.InvoiceID)) || byPos;
    if (seen.has(u.CustomerID)) { failed.push({ CustomerID: u.CustomerID, InvoiceNumber: u.InvoiceNumber, error: 'Xero answered twice for this invoice - check it in Xero' }); return; }
    seen.add(u.CustomerID);
    const status = String(inv.StatusAttributeString || '').toUpperCase();
    const verrs = (inv.ValidationErrors || []).map((v) => v.Message).filter(Boolean);
    // Xero answers OK, or WARNING when it saved the invoice but adjusted something; anything else was not saved
    const ok = (status === 'OK' || status === 'WARNING') && !inv.HasErrors && verrs.length === 0;
    if (!ok) { failed.push({ CustomerID: u.CustomerID, InvoiceNumber: u.InvoiceNumber, error: (verrs.join('; ') || 'Xero rejected the update').slice(0, 300) }); return; }
    // never swallow what Xero adjusted: report its warnings and compare what came back with what was sent
    const warnings = (inv.Warnings || []).map((w) => w.Message).filter(Boolean);
    if (inv.InvoiceID && byPos && byPos.CustomerID !== u.CustomerID) warnings.push('Xero answered in a different order than sent - matched by InvoiceID');
    const back = Array.isArray(inv.LineItems) ? inv.LineItems : [];
    const sent = u.body.LineItems;
    if (back.length !== sent.length) warnings.push(`Xero returned ${back.length} lines but ${sent.length} were sent - check the invoice`);
    else {
      const diff = [];
      sent.forEach((a, i) => { const x = back[i]; if (String(a.ItemCode ?? '') !== String(x.ItemCode ?? '') || norm(a.Description) !== norm(x.Description) || Math.abs(num(a.Quantity) - num(x.Quantity)) > 1e-6 || Math.abs(num(a.UnitAmount) - num(x.UnitAmount)) > 1e-6) diff.push(i + 1); });
      if (diff.length) warnings.push(`line(s) ${diff.slice(0, 8).join(', ')} came back different from what was sent (order, text, quantity or price) - check the invoice`);
    }
    for (const l of u.lines) {
      const hit = back.find((x) => String(x.ItemCode || '') === l.ItemCode && norm(x.Description) === norm(l.Description));
      if (!hit) warnings.push(`line "${String(l.Description).replace(/\n/g, ' / ')}" was not found on the invoice Xero returned`);
      else if (!hit.AccountCode) warnings.push(`line "${String(l.Description).replace(/\n/g, ' / ')}" has no account code (item ${l.ItemCode} has no default sales account in Xero) - set one before approving this draft`);
    }
    if (u.before && Number.isFinite(num(u.before.SubTotal)) && inv.SubTotal !== undefined && inv.SubTotal !== null) {
      const tol = 0.01 + 0.005 * u.lines.length;      // Xero rounds every line to the cent
      const added = num(u.addedAmount) + num(u.levyAdded || 0);      // the raised fuel levy line is part of what was added
      const expSub = num(u.before.SubTotal) + added;
      if (Math.abs(num(inv.SubTotal) - expSub) > tol) warnings.push(`sub total is ${inv.SubTotal} but should be about ${expSub.toFixed(2)} (${u.before.SubTotal} before + ${u.addedAmount} new lines${num(u.levyAdded || 0) ? ` + ${u.levyAdded} fuel levy` : ''}) - check the invoice`);
      if (Number.isFinite(num(u.before.Total)) && inv.Total !== undefined && inv.Total !== null) {
        const expTot = num(u.before.Total) + added * 1.1;
        if (Math.abs(num(inv.Total) - expTot) > tol * 1.1 + 0.01) warnings.push(`total is ${inv.Total} but should be about ${expTot.toFixed(2)} (${u.before.Total} before + new lines with GST) - check the invoice`);
      }
    }
    done.push({ CustomerID: u.CustomerID, InvoiceNumber: u.InvoiceNumber, ContactName: u.ContactName, firstOverweight: !!u.firstOverweight, addedOverweight: u.addedOverweight, addedCredits: u.addedCredits, addedAmount: u.addedAmount, levyAdded: num(u.levyAdded || 0), reference: inv.Reference, total: inv.Total, subTotal: inv.SubTotal, before: u.before || null, warnings, lines: u.lines.map((l) => ({ d: l.Description, q: l.Quantity, u: l.UnitAmount })) });
  });
});
return [{ json: { done, failed } }];
