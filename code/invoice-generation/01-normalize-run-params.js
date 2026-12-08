// Decide which billing window this run covers.
// Window 1 is the 1st to the 15th, window 2 is the 16th to the end of the month.
// Australia/Sydney is the business timezone. The calendar maths below uses plain YYYY-MM-DD strings.
const input = $input.first().json || {};
const ClientID = input.ClientID || 'DEMO_CLIENT';
const sydneyToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
const asOf = /^\d{4}-\d{2}-\d{2}$/.test(String(input.AsOfDate || '')) ? String(input.AsOfDate) : sydneyToday;
const [y, m, d] = asOf.split('-').map(Number);
let runType = String(input.RunType || 'AUTO').toUpperCase();
if (!['AUTO', 'W1', 'W2'].includes(runType)) throw new Error(`RunType must be AUTO, W1 or W2 (got '${input.RunType}')`);
if (runType === 'AUTO') runType = d <= 20 ? 'W1' : 'W2';          // the 12th run builds window 1, the 26th run builds window 2
const pad = (n) => String(n).padStart(2, '0');
const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
const startDay = runType === 'W1' ? 1 : 16;
const endDay = runType === 'W1' ? 15 : lastDay;
const rangeStart = `${y}-${pad(m)}-${pad(startDay)}`;
const rangeEnd = `${y}-${pad(m)}-${pad(endDay)}`;
// The draft is dated on the day it is due to be sent, so nobody has to re-date it. A late run is dated today, never back-dated.
const InvoiceDate = asOf > rangeEnd ? asOf : rangeEnd;
const nextDay = new Date(Date.UTC(y, m - 1, endDay + 1));
// Existing invoices are looked up to 10 days after the window, then judged by the service dates on their lines.
const lookEnd = new Date(Date.UTC(y, m - 1, endDay + 11));
// ...and 14 days before it: an invoice of the previous window can already carry the first day of this one.
const lookStart = new Date(Date.UTC(y, m - 1, startDay - 14));
const truthy = (v) => v === true || String(v).toLowerCase() === 'true';
// Bin rent: 2 weeks of rent per fortnightly invoice. LEGACY keeps the older count of weeks touched by the window.
const rentRaw = String(input.RentWeeks === undefined || input.RentWeeks === null || input.RentWeeks === '' ? '2' : input.RentWeeks).toUpperCase();
if (!['LEGACY', '2'].includes(rentRaw)) throw new Error(`RentWeeks must be LEGACY or 2 (got '${input.RentWeeks}')`);
const RentWeeks = rentRaw === '2' ? 2 : 'LEGACY';
const only = Array.isArray(input.OnlyCustomerIDs) ? input.OnlyCustomerIDs.map(String) : (input.OnlyCustomerIDs ? String(input.OnlyCustomerIDs).split(',').map((s) => s.trim()).filter(Boolean) : []);
return [{ json: {
  ClientID, RunType: runType, AsOfDate: asOf, InvoiceDate, rangeStart, rangeEnd, DueDays: 3,
  DryRun: truthy(input.DryRun), Force: truthy(input.Force), RentWeeks, OnlyCustomerIDs: only,
  xeroWhere: `Type=="ACCREC" && Date >= DateTime(${lookStart.getUTCFullYear()}, ${lookStart.getUTCMonth() + 1}, ${lookStart.getUTCDate()}) && Date < DateTime(${lookEnd.getUTCFullYear()}, ${lookEnd.getUTCMonth() + 1}, ${lookEnd.getUTCDate()})`,
} }];
