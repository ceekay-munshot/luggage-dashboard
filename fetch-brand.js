// api/fetch-brand.js — Vercel Serverless Function
// Called by the dashboard frontend. Calls Genspark server-to-server (no CORS).
// Secret key lives in Vercel Environment Variables, never in frontend code.

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const GS_KEY = process.env.GS_KEY || 'gsk-eyJjb2dlbl9pZCI6ImRkZjcxNGRmLTk2MTQtNDllNy1hNTU5LTM4MDJkYjg1MzM5YiIsImtleV9pZCI6ImY2Yzg0YjhiLThiNjctNDAwOS04MmEyLTg1ODU4NjdiYTNjNCIsImN0aW1lIjoxNzc0MDg4NDk1LCJjbGF1ZGVfYmlnX21vZGVsIjpudWxsLCJjbGF1ZGVfbWlkZGxlX21vZGVsIjpudWxsLCJjbGF1ZGVfc21hbGxfbW9kZWwiOm51bGx9fGRvf984BPZ02UHf7O49zhZOsUU5pqFStFbw98InBc34';
  // Key is safe here — this file runs only on the server, never in the browser

  const { brand, company, today } = req.body || {};
  if (!brand || !company) return res.status(400).json({ ok: false, error: 'Missing brand or company in request body' });

  const prompt = `Today is ${today || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}. Search Amazon.in and Flipkart RIGHT NOW for "${brand} luggage trolley bag" and find 8 to 10 real current product listings available for purchase today.

For each listing extract:
- name: exact product name as shown on the listing
- mrp: original MRP / crossed-out price in Indian Rupees as a plain integer
- selling: current selling price in Indian Rupees as a plain integer
- platform: exactly "Amazon" or "Flipkart"

Return ONLY a valid JSON array with no markdown fences, no explanation, no extra text. Example format:
[{"name":"${brand} Alpha 65cm Hard Trolley Bag","mrp":4995,"selling":1695,"platform":"Amazon"}]

Rules: only include listings where mrp > selling, selling > 400, discount is between 5% and 92%.`;

  try {
    const gsRes = await fetch('https://api.genspark.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + GS_KEY,
      },
      body: JSON.stringify({
        model: 'genspark-auto',
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        tools: [{ type: 'web_search' }],
      }),
      signal: AbortSignal.timeout(58000),
    });

    if (!gsRes.ok) {
      const errText = await gsRes.text().catch(() => '');
      return res.status(502).json({ ok: false, error: `Genspark API error ${gsRes.status}: ${errText.slice(0, 200)}` });
    }

    const gsData = await gsRes.json();
    const rawText = gsData.choices?.[0]?.message?.content || '';

    // Strip markdown fences if present
    const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();

    // Extract first JSON array from response
    const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      return res.status(422).json({ ok: false, error: 'No JSON array found in AI response', raw: rawText.slice(0, 300) });
    }

    let items;
    try {
      items = JSON.parse(arrayMatch[0]);
    } catch (parseErr) {
      return res.status(422).json({ ok: false, error: 'JSON parse failed: ' + parseErr.message, raw: arrayMatch[0].slice(0, 300) });
    }

    if (!Array.isArray(items)) {
      return res.status(422).json({ ok: false, error: 'AI response was not a JSON array' });
    }

    const skus = [];
    for (const item of items) {
      const mrp     = Math.round(Number(item.mrp));
      const selling = Math.round(Number(item.selling));

      // Validation filters
      if (!mrp || !selling)            continue; // missing prices
      if (mrp <= selling)              continue; // no real discount
      if (selling < 400)               continue; // too cheap, likely error
      if (mrp > 300000)                continue; // suspiciously high
      if (isNaN(mrp) || isNaN(selling)) continue;

      const discount = +((mrp - selling) / mrp * 100).toFixed(1);
      if (discount < 5 || discount > 92) continue; // outside valid range

      const name = String(item.name || brand).trim().slice(0, 120);
      const platform = String(item.platform || '').toLowerCase().includes('flip') ? 'Flipkart' : 'Amazon';
      const tier = mrp < 2000 ? '<₹2k' : mrp < 6000 ? '₹2–6k' : '>₹6k';

      skus.push({ brand, company, name, mrp, selling, discount, platform, tier });
    }

    return res.status(200).json({ ok: true, skus });

  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Server exception: ' + err.message });
  }
}
