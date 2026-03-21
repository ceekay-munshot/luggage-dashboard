export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  const GS_KEY = process.env.GS_KEY || 'gsk-eyJjb2dlbl9pZCI6ImRkZjcxNGRmLTk2MTQtNDllNy1hNTU5LTM4MDJkYjg1MzM5YiIsImtleV9pZCI6ImY2Yzg0YjhiLThiNjctNDAwOS04MmEyLTg1ODU4NjdiYTNjNCIsImN0aW1lIjoxNzc0MDg4NDk1LCJjbGF1ZGVfYmlnX21vZGVsIjpudWxsLCJjbGF1ZGVfbWlkZGxlX21vZGVsIjpudWxsLCJjbGF1ZGVfc21hbGxfbW9kZWwiOm51bGx9fGRvf984BPZ02UHf7O49zhZOsUU5pqFStFbw98InBc34';
  const { brand, company, today } = req.body || {};
  if (!brand || !company) return res.status(400).json({ ok: false, error: 'Missing brand or company' });
  const prompt = `Today is ${today}. Search Amazon.in and Flipkart RIGHT NOW for "${brand} luggage trolley bag" and find 8 to 10 real current product listings available for purchase today.\n\nFor each listing extract:\n- name: exact product name\n- mrp: original MRP crossed-out price in Indian Rupees as integer\n- selling: current selling price in Indian Rupees as integer\n- platform: exactly "Amazon" or "Flipkart"\n\nReturn ONLY a valid JSON array, no markdown, no explanation:\n[{"name":"${brand} Trolley","mrp":4995,"selling":1695,"platform":"Amazon"}]\n\nOnly include: mrp > selling, selling > 400, discount 5-92%.`;
  try {
    const gsRes = await fetch('https://api.genspark.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GS_KEY },
      body: JSON.stringify({ model: 'genspark-auto', messages: [{ role: 'user', content: prompt }], stream: false, tools: [{ type: 'web_search' }] }),
      signal: AbortSignal.timeout(58000),
    });
    if (!gsRes.ok) { const t = await gsRes.text().catch(()=>''); return res.status(502).json({ ok: false, error: `Genspark ${gsRes.status}: ${t.slice(0,200)}` }); }
    const gsData = await gsRes.json();
    const rawText = gsData.choices?.[0]?.message?.content || '';
    const cleaned = rawText.replace(/```json/gi,'').replace(/```/g,'').trim();
    const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!arrayMatch) return res.status(422).json({ ok: false, error: 'No JSON array in AI response' });
    let items;
    try { items = JSON.parse(arrayMatch[0]); } catch(e) { return res.status(422).json({ ok: false, error: 'Parse error: '+e.message }); }
    const skus = [];
    for (const item of items) {
      const mrp = Math.round(Number(item.mrp)), selling = Math.round(Number(item.selling));
      if (!mrp||!selling||mrp<=selling||selling<400||mrp>300000) continue;
      const discount = +((mrp-selling)/mrp*100).toFixed(1);
      if (discount<5||discount>92) continue;
      skus.push({ brand, company, name: String(item.name||brand).slice(0,120), mrp, selling, discount, platform: String(item.platform||'').toLowerCase().includes('flip')?'Flipkart':'Amazon', tier: mrp<2000?'<\u20b92k':mrp<6000?'\u20b92\u20136k':'>\u20b96k' });
    }
    return res.status(200).json({ ok: true, skus });
  } catch(err) { return res.status(500).json({ ok: false, error: 'Server error: '+err.message }); }
}
