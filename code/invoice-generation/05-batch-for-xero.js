// Xero accepts up to 50 invoices per request. 25 keeps each request small and well inside the rate limit.
const c = $('Collect GS-20 Results').first().json;
const SIZE = 25; const out = [];
for (let i = 0; i < c.passed.length; i += SIZE) {
  const slice = c.passed.slice(i, i + SIZE);
  out.push({ json: { batch: out.length, specIdx: slice.map((p) => p.idx), Invoices: slice.map((p) => p.Invoice) } });
}
return out;
