const { createAi, generateImage, getLanguage, jsonResponse, localizedError } = require('./_shared.cjs');

exports.handler = async event => {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Faqat POST so‘rovi qo‘llab-quvvatlanadi.' });
  }

  const ai = createAi();
  if (!ai) {
    return jsonResponse(503, { error: 'Server sozlamalarida API kaliti o‘rnatilmagan.' });
  }

  let body;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body || '';
    if (Buffer.byteLength(rawBody, 'utf8') > 32_768) {
      return jsonResponse(400, { error: 'So‘rov hajmi juda katta.' });
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, { error: 'So‘rov formati noto‘g‘ri.' });
  }

  const language = getLanguage(body?.language);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 8_000) {
    return jsonResponse(400, { error: 'Rasm uchun tavsif bo‘sh yoki juda uzun.' });
  }

  try {
    const image = await generateImage(ai, prompt);
    return jsonResponse(200, image, { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('Image generation failed:', error);
    const errorStatus = Number(error.status || error.code || error.error?.code);
    if (errorStatus === 429) {
      return jsonResponse(503, {
        error: 'Rasm generatsiyasi API kvotasi tugagan. API kalitning to‘lov/kvota sozlamasini tekshiring.'
      }, { 'Cache-Control': 'no-store' });
    }
    const status = errorStatus === 429 || errorStatus >= 500 ? 503 : 502;
    const message = status === 503
      ? localizedError(language, 'busy')
      : [400, 401, 403].includes(errorStatus)
        ? localizedError(language, 'config')
        : localizedError(language, 'error');
    return jsonResponse(status, { error: message });
  }
};
