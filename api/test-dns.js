const https = require('https');
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const hosts = ['api.genspark.ai', 'genspark.ai', 'www.genspark.ai'];
  const results = {};
  for (const host of hosts) {
    await new Promise(function(resolve) {
      const r = https.request({ hostname: host, path: '/v1/models', method: 'GET', timeout: 5000 }, function(resp) {
        results[host] = 'REACHABLE - HTTP ' + resp.statusCode;
        resolve();
      });
      r.on('error', function(e) { results[host] = 'ERROR: ' + e.message; resolve(); });
      r.on('timeout', function() { results[host] = 'TIMEOUT'; r.destroy(); resolve(); });
      r.end();
    });
  }
  res.status(200).json({ results });
};
