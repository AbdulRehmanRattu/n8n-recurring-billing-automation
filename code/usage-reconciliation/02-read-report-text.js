// Turns the uploaded file (csv, or the csv inside the zip) into text.
const item = $input.first();
const keys = Object.keys(item.binary || {});
const key = keys.find((k) => /^file_0$/.test(k)) || keys.find((k) => /csv/i.test(String((item.binary[k] || {}).fileName || ''))) || keys[0];
if (!key) throw new Error('No file found to read');
const buf = await this.helpers.getBinaryDataBuffer(0, key);
const text = buf.toString('utf8');
if (!/Customer Number/.test(text.slice(0, 400))) throw new Error('This does not look like the supplier report (no "Customer Number" header in the first line)');
return [{ json: { csvText: text, bytes: buf.length } }];
