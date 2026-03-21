const https = require('https');
const GS_KEY = process.env.GS_KEY || 'gsk-eyJjb2dlbl9pZCI6ImRkZjcxNGRmLTk2MTQtNDllNy1hNTU5LTM4MDJkYjg1MzM5YiIsImtleV9pZCI6ImY2Yzg0YjhiLThiNjctNDAwOS04MmEyLTg1ODU4NjdiYTNjNCIsImN0aW1lIjoxNzc0MDg4NDk1LCJjbGF1ZGVfYmlnX21vZGVsIjpudWxsLCJjbGF1ZGVfbWlkZGxlX21vZGVsIjpudWxsLCJjbGF1ZGVfc21hbGxfbW9kZWwiOm51bGx9fGRvf984BPZ02UHf7O49zhZOsUU5pqFStFbw98InBc34';

function post(host, path, body) {
  return new Promise(function(resolve) {
    var s = JSON.stringify(body);
    var r = https.request({ hostname: host, path: path, method: 'POST', timeout: 10000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s), 'Authorization': 'Bearer ' + GS_KEY }
    }, function(res) {
      var d = ''; res.on('data', function(c){ d+=c; }); res.on('end', function(){ resolve('HTTP '+res.statusCode+' — '+d.slice(0,300)); });
    });
    r.on('error', function(e){ resolve('ERROR: '+e.message); });
    r.on('timeout', function(){ r.destroy(); resolve('TIMEOUT'); });
    r.write(s); r.end();
  });
}

const BODY = { model: 'genspark-auto', messages: [{ role: 'user', content: 'say: {"test":"ok"}' }], stream: false };

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).json({
    a: await post('genspark.ai', '/v1/chat/completions', BODY),
    b: await post('www.genspark.ai', '/v1/chat/completions', BODY),
    c: await post('genspark.ai', '/api/v1/chat/completions', BODY)
  });
};
