// Entry from the upload form: only an explicit "Apply" choice can change invoices. Anything else is a preview.
const it = $input.first(); const j = it.json || {}; const bin = it.binary || {};
const key = Object.keys(bin)[0];
if (!key) throw new Error('No report file was received');
const fileName = String(bin[key].fileName || '').toLowerCase();
const params = {
  ClientID: 'DEMO_CLIENT', RunType: String(j['Window'] || 'AUTO').toUpperCase(), AsOfDate: String(j['AsOfDate'] || '').trim(),
  DryRun: !/^apply/i.test(String(j['Mode'] || '')), FileName: fileName, IsZip: fileName.endsWith('.zip'),
};
return [{ json: params, binary: { report: bin[key] } }];
