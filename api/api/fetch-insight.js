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
    req.setTimeout(30000, function() { req.destroy(new Error('Request timed out')); });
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

  var companyStats = (req.body && req.body.companyStats) || null;
  var today = (req.body && req.body.today) || new Date().toDateString();

  if (!companyStats) { res.status(400).json({ ok: false, error: 'Missing companyStats' }); return; }

  var table = companyStats.map(function(c) {
    return c.company + ': Avg ' + c.avg + '%, Median ' + c.median + '%, Range ' + c.min + '-' + c.max + '%, ' + c.count + ' SKUs';
  }).join('\n');

  var prompt = 'Indian luggage e-commerce discount data as of ' + today + ':\n\n' + table + '\n\nIn 3 sentences (one per company: VIP Group, Safari Industries, Samsonite Group), analyse pricing strategy and margin outlook. Be direct.';

  var requestBody = {
    model: 'genspark-auto',
    messages: [
      { role: 'system', content: 'You are a sharp equity analyst covering Indian consumer brands.' },
      { role: 'user', content: prompt }
    ],
    stream: false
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
      res.status(502).json({ ok: false, error: 'Genspark returned HTTP ' + result.status + ': ' + result.body.slice(0, 200) });
      return;
    }

    var gsData;
    try { gsData = JSON.parse(result.body); }
    catch(e) { res.status(502).json({ ok: false, error: 'Response not JSON: ' + result.body.slice(0, 200) }); return; }

    var insight = gsData.choices && gsData.choices[0] && gsData.choices[0].message ? gsData.choices[0].message.content.trim() : '';
    res.status(200).json({ ok: true, insight: insight });

  } catch(err) {
    res.status(500).json({ ok: false, error: 'Exception: ' + err.message });
  }
};
