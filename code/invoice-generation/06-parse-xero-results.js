// Xero is called with SummarizeErrors=false, so every invoice in a batch is reported OK or ERROR on its own.
const c = $('Collect GS-20 Results').first().json;
const batches = $('Batch For Xero').all().map((i) => i.json);
const resp = $input.all().map((i) => i.json);
const byIdx = new Map(c.passed.map((p) => [p.idx, p]));
const brief = (s) => ({ idx: s.idx, CustomerID: s.CustomerID, SupplierCustomerID: s.SupplierCustomerID, ContactName: s.ContactName });
const created = [], failed = [];
batches.forEach((b, bi) => {
  const r = resp[bi] || {};
  const list = Array.isArray(r.Invoices) ? r.Invoices : null;
  if (!list || list.length !== b.specIdx.length) {
    const err = (r.error && (r.error.message || JSON.stringify(r.error))) || r.message || `Xero returned ${list ? list.length : 'no'} invoices for a batch of ${b.specIdx.length}`;
    for (const idx of b.specIdx) failed.push({ ...brief(byIdx.get(idx)), error: String(err).slice(0, 400), retryable: true });
    return;
  }
  list.forEach((inv, k) => {
    const spec = byIdx.get(b.specIdx[k]);
    const ok = String(inv.StatusAttributeString || '').toUpperCase() === 'OK' && inv.InvoiceID && !inv.HasErrors;
    if (ok) created.push({ ...brief(spec), XeroInvoiceID: inv.InvoiceID, XeroInvoiceNumber: inv.InvoiceNumber, SubTotal: typeof inv.SubTotal === 'number' ? inv.SubTotal : spec.SubTotal, Total: inv.Total, Status: inv.Status || 'DRAFT', InvoiceDate: spec.Invoice.Date, DueDate: spec.Invoice.DueDate });
    else failed.push({ ...brief(spec), error: ((inv.ValidationErrors || []).map((v) => v.Message).join('; ') || 'Xero rejected the invoice').slice(0, 400), retryable: false });
  });
});
return [{ json: { created, failed } }];
