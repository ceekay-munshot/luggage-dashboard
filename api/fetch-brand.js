const https = require('https');

const GS_KEY = process.env.GS_KEY || 'gsk-eyJjb2dlbl9pZCI6ImRkZjcxNGRmLTk2MTQtNDllNy1hNTU5LTM4MDJkYjg1MzM5YiIsImtleV9pZCI6ImY2Yzg0YjhiLThiNjctNDAwOS04MmEyLTg1ODU4NjdiYTNjNCIsImN0aW1lIjoxNzc0MDg4NDk1LCJjbGF1ZGVfYmlnX21vZGVsIjpudWxsLCJjbGF1ZGVfbWlkZGxlX21vZGVsIjpudWxsLCJjbGF1ZGVfc21hbGxfbW9kZWwiOm51bGx9fGRvf984BPZ02UHf7O49zhZOsUU5pqFStFbw98InBc34';

function httpsPost(hostname, path, headers, body) {
  return new Promise(function(resolve, reject) {
    var bodyStr = JSON.stringify(body);
    var options = {
      hostname: hostname,
      path: path,
      method: 'POST',
      headers: Object.assign({ 'Content-Length': Buffer.byteLength(bodyStr) }, headers)
    };
    var req = https.request(options, function(res) {
      var data = '';
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() { resolve({ status: res.statusCode, body: data }); });
    });
    req.on('error', reject);
    req.setTimeout(60000, function() { req.destroy(new Error('Request timed out')); });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed' }); return; }

  var brand = (req.body && req.body.brand) || '';
  var company = (req.body && req.body.company) || '';
  var today = (req.body && req.body.today) || new Date().toDateString();

  if (!brand || !company) { res.status(400).json({ ok: false, error: 'Missing brand or company' }); return; }

  var prompt = 'Today is ' + today + '. Search Amazon.in and Flipkart RIGHT NOW for "' + brand + ' luggage trolley bag" and find 8 to 10 real current product listings.\n\nReturn ONLY a valid JSON array:\n[{"name":"' + brand + ' Trolley","mrp":4995,"selling":1695,"platform":"Amazon"}]\n\nRules: mrp > selling, selling > 400, discount 5-92%. Fields: name, mrp, selling, platform (exactly "Amazon" or "Flipkart").';

  var requestBody = {
    model: 'genspark-auto',
    messages: [{ role: 'user', content: prompt }],
    stream: false,
    tools: [{ type: 'web_search' }]
  };

  try {
    var result = await httpsPost(
      'api.genspark.ai',
      '/v1/chat/completions',
      {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + GS_KEY
      },
      requestBody
    );

    if (result.status !== 200) {
      res.status(502).json({ ok: false, error: 'Genspark returned HTTP ' + result.status + ': ' + result.body.slice(0, 300) });
      return;
    }

    var gsData;
    try { gsData = JSON.parse(result.body); }
    catch(e) { res.status(502).json({ ok: false, error: 'Genspark response not JSON: ' + result.body.slice(0, 200) }); return; }

    var rawText = gsData.choices && gsData.choices[0] && gsData.choices[0].message ? gsData.choices[0].message.content : '';
    var cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    var arrayMatch = cleaned.match(/\[[\s\S]*\]/);

    if (!arrayMatch) {
      res.status(422).json({ ok: false, error: 'No JSON array in AI response. Got: ' + rawText.slice(0, 200) });
      return;
    }

    var items;
    try { items = JSON.parse(arrayMatch[0]); }
    catch(e) { res.status(422).json({ ok: false, error: 'JSON parse failed: ' + e.message }); return; }

    var skus = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var mrp = Math.round(Number(item.mrp));
      var selling = Math.round(Number(item.selling));
      if (!mrp || !selling || mrp <= selling || selling < 400 || mrp > 300000) continue;
      var discount = parseFloat(((mrp - selling) / mrp * 100).toFixed(1));
      if (discount < 5 || discount > 92) continue;
      var platform = String(item.platform || '').toLowerCase().indexOf('flip') !== -1 ? 'Flipkart' : 'Amazon';
      var tier = mrp < 2000 ? '<\u20b92k' : mrp < 6000 ? '\u20b92\u20136k' : '>\u20b96k';
      skus.push({ brand: brand, company: company, name: String(item.name || brand).slice(0, 120), mrp: mrp, selling: selling, discount: discount, platform: platform, tier: tier });
    }

    res.status(200).json({ ok: true, skus: skus });

  } catch(err) {
    res.status(500).json({ ok: false, error: 'Exception: ' + err.message });
  }
};
