const c = $('Compute Reconciliation').first().json;
const SIZE = 25; const out = [];
for (let i = 0; i < c.updates.length; i += SIZE) {
  const slice = c.updates.slice(i, i + SIZE);
  out.push({ json: { batch: out.length, customerIds: slice.map((u) => u.CustomerID), Invoices: slice.map((u) => ({ Type: 'ACCREC', ...u.body })) } });
}
return out;
