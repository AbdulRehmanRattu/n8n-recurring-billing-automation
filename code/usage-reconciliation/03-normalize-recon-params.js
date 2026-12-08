// Which billing window is being reconciled: W1 = 1st to 15th, W2 = 16th to the end of the month.
// Australia/Sydney is the business timezone.
// Entry points: the upload form or a call from another workflow (everything in the item).
// Daily = true is the automatic daily check. AutoApply = true applies new lines to the draft invoices
// of this window (safe to run every day). Without AutoApply the run is a preview that never edits.
let input = $input.first().json || {};
try { input = { ...$('Prepare Input').first().json, csvText: input.csvText }; } catch (e) { /* not started from the form */ }
const truthy = (v) => v === true || String(v).toLowerCase() === 'true';
const ClientID = String(input.ClientID || '').trim();
// There is no default client: a run that names no client stops.
if (!ClientID) throw new Error('No ClientID in the run: the client must be named (there is no default client)');
const Daily = truthy(input.Daily);
const AutoApplyRequested = Daily && truthy(input.AutoApply);
const sydneyToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
const asOf = /^\d{4}-\d{2}-\d{2}$/.test(String(input.AsOfDate || '')) ? String(input.AsOfDate) : sydneyToday;
let [y, m, d] = asOf.split('-').map(Number);
let runType = String(input.RunType || 'AUTO').toUpperCase();
if (!['AUTO', 'W1', 'W2'].includes(runType)) throw new Error(`Window must be AUTO, W1 or W2 (got '${input.RunType}')`);
if (runType === 'AUTO') {
  if (Daily) runType = d <= 15 ? 'W1' : 'W2';                       // the window that contains today
  else if (d >= 10 && d <= 20) runType = 'W1';                      // uploaded around the mid-month invoice day
  else if (d >= 21) runType = 'W2';                                 // around the month-end invoice day
  else { runType = 'W2'; m -= 1; if (m === 0) { m = 12; y -= 1; } } // 1st to 9th: the previous month's second window
}
// The automatic update starts the day after the invoice run (13th to 15th, or the 27th onwards).
// On every other day the daily e-mail is a preview. IgnoreApplyDay = true is only for tests.
const dayOfAsOf = Number(asOf.slice(8, 10));
const applyDayOk = runType === 'W1' ? (dayOfAsOf >= 13 && dayOfAsOf <= 15) : dayOfAsOf >= 27;
// ApplyPausedUntil pauses the automatic update until a date.
// The pause ends by itself on that date.
const pausedUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(input.ApplyPausedUntil || '')) ? String(input.ApplyPausedUntil) : '2000-01-01';
const applyPaused = asOf < pausedUntil;
const AutoApply = AutoApplyRequested && !applyPaused && (truthy(input.IgnoreApplyDay) || applyDayOk);
const pad = (n) => String(n).padStart(2, '0');
const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
const startDay = runType === 'W1' ? 1 : 16;
const rangeStart = `${y}-${pad(m)}-${pad(startDay)}`;
const rangeEnd = `${y}-${pad(m)}-${runType === 'W1' ? '15' : pad(lastDay)}`;
const back = new Date(Date.UTC(y, m - 1, startDay - 30));
const ledgerFrom = `DateTime(${back.getUTCFullYear()}, ${back.getUTCMonth() + 1}, ${back.getUTCDate()})`;
const only = Array.isArray(input.OnlyCustomerIDs) ? input.OnlyCustomerIDs.map(String) : (input.OnlyCustomerIDs ? String(input.OnlyCustomerIDs).split(',').map((s) => s.trim()).filter(Boolean) : []);
return [{ json: {
  ClientID, RunType: runType, AsOfDate: asOf, rangeStart, rangeEnd, Daily, AutoApply, AutoApplyRequested, ApplyDayOk: applyDayOk, ApplyPaused: AutoApplyRequested && applyPaused, ApplyPausedUntil: pausedUntil, DryRun: Daily ? !AutoApply : (input.DryRun === undefined ? true : truthy(input.DryRun)), OnlyCustomerIDs: only,
  csvText: input.csvText, xeroWhere: `Type=="ACCREC" && Date >= ${ledgerFrom}`,
} }];
