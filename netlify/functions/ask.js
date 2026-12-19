// Gemini API を呼ぶ中継用の関数。APIキーはNetlifyの環境変数に置き、ブラウザには出しません。
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  const key = process.env.GEMINI_API_KEY;
  if (!key) return { statusCode: 500, body: 'GEMINI_API_KEY is not set' };

  // 任意: ACCESS_CODE を設定すると、知っている人だけが使えます
  const code = process.env.ACCESS_CODE;
  if (code && event.headers['x-access-code'] !== code) return { statusCode: 401, body: 'Unauthorized' };

  let prompt;
  try { prompt = JSON.parse(event.body).prompt; } catch { return { statusCode: 400, body: 'Bad Request' }; }
  if (typeof prompt !== 'string' || !prompt || prompt.length > 4000) return { statusCode: 400, body: 'Bad Request' };

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error('Gemini error', res.status, JSON.stringify(data).slice(0, 500));
      return { statusCode: 502, body: 'Gemini API error' };
    }
    const cand = (data.candidates || [])[0] || {};
    const text = ((cand.content || {}).parts || []).map((p) => p.text || '').join('');
    const chunks = ((cand.groundingMetadata || {}).groundingChunks) || [];
    const sources = chunks.filter((c) => c.web && c.web.uri).map((c) => ({ title: c.web.title || c.web.uri, url: c.web.uri }));
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, sources }) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, body: 'Server error' };
  }
};
