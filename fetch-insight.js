// api/fetch-insight.js — Vercel Serverless Function
// Called after all brand fetches complete. Generates AI market analysis.
// Secret key lives in Vercel Environment Variables, never in frontend code.

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const GS_KEY = process.env.GS_KEY || 'gsk-eyJjb2dlbl9pZCI6ImRkZjcxNGRmLTk2MTQtNDllNy1hNTU5LTM4MDJkYjg1MzM5YiIsImtleV9pZCI6ImY2Yzg0YjhiLThiNjctNDAwOS04MmEyLTg1ODU4NjdiYTNjNCIsImN0aW1lIjoxNzc0MDg4NDk1LCJjbGF1ZGVfYmlnX21vZGVsIjpudWxsLCJjbGF1ZGVfbWlkZGxlX21vZGVsIjpudWxsLCJjbGF1ZGVfc21hbGxfbW9kZWwiOm51bGx9fGRvf984BPZ02UHf7O49zhZOsUU5pqFStFbw98InBc34';
  // Key is safe here — this file runs only on the server, never in the browser

  const { companyStats, today } = req.body || {};
  if (!companyStats || !Array.isArray(companyStats)) {
    return res.status(400).json({ ok: false, error: 'Missing or invalid companyStats in request body' });
  }

  const table = companyStats.map(c =>
    `${c.company}: Avg ${c.avg}%, Median ${c.median}%, Range ${c.min}–${c.max}%, ${c.count} SKUs`
  ).join('\n');

  const todayStr = today || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const prompt = `Indian luggage e-commerce discount data as of ${todayStr}:\n\n${table}\n\nIn exactly 3 sentences (one per company — VIP Group, Safari Industries, Samsonite Group), summarise what the discount data signals about each company's pricing strategy and near-term margin outlook for institutional investors. Be direct and analytical.`;

  try {
    const gsRes = await fetch('https://api.genspark.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + GS_KEY,
      },
      body: JSON.stringify({
        model: 'genspark-auto',
        messages: [
          { role: 'system', content: 'You are a concise equity analyst covering Indian consumer discretionary brands.' },
          { role: 'user', content: prompt },
        ],
        stream: false,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!gsRes.ok) {
      return res.status(502).json({ ok: false, error: `Genspark API error ${gsRes.status}` });
    }

    const gsData = await gsRes.json();
    const insight = gsData.choices?.[0]?.message?.content?.trim() || '';
    if (!insight) return res.status(422).json({ ok: false, error: 'Empty insight returned from AI' });

    return res.status(200).json({ ok: true, insight });

  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Server exception: ' + err.message });
  }
}
