// CRITICAL results hold that invoice for a person. Warnings proceed and are reported.
const b = $('Build Invoices (Legacy Parity)').first().json;
const results = $input.all().map((i) => i.json);
const mismatch = results.length !== b.ready.length;
const passed = [], gsHeld = [], gsWarnings = [];
b.ready.forEach((r, i) => {
  const g = mismatch ? { severity: 'CRITICAL', issues: [{ message: `GS-20 returned ${results.length} results for ${b.ready.length} invoices - not trusting any of them` }] } : (results[i] || { severity: 'CRITICAL', issues: [{ message: 'No GS-20 result' }] });
  if (g.severity === 'CRITICAL') gsHeld.push({ SupplierCustomerID: r.SupplierCustomerID, CustomerIDs: [r.CustomerID], ContactName: r.ContactName, code: 'GS20_CRITICAL', detail: (g.issues || []).map((x) => x.message).join('; ') });
  else { if (g.severity === 'WARNING') gsWarnings.push({ CustomerID: r.CustomerID, issues: g.issues }); passed.push({ ...r, gs20: g.severity }); }
});
return [{ json: { passed, gsHeld, gsWarnings } }];
