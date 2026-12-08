const apiKey = $('Get Mailgun API Key').first().json.value;
const b64 = Buffer.from('api:' + apiKey).toString('base64');
return [{ json: { authHeader: 'Basic ' + b64 } }];
