const {
  createAi,
  generateContent,
  getLanguage,
  jsonResponse,
  localizedError,
  modelIds,
  normalizeDisplayName
} = require('./_shared.cjs');

const defaultModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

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
    if (Buffer.byteLength(rawBody, 'utf8') > 25_165_824) {
      return jsonResponse(400, { error: 'So‘rov hajmi juda katta.' });
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, { error: 'So‘rov formati noto‘g‘ri yoki hajmi katta.' });
  }

  const messages = body?.messages;
  const requestedModel = body?.model || defaultModel;
  const language = getLanguage(body?.language);
  const assistantName = normalizeDisplayName(body?.assistantName, 'Ilyos');
  const userName = normalizeDisplayName(body?.userName);
  if (assistantName === null || userName === null) {
    return jsonResponse(400, { error: localizedError(language, 'name') });
  }
  if (typeof requestedModel !== 'string' || !modelIds.has(requestedModel)) {
    return jsonResponse(400, { error: localizedError(language, 'model') });
  }
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 50 ||
      messages.some(message =>
        !message || !['user', 'model'].includes(message.role) ||
        (typeof message.text !== 'string' && !message.image)
      ) || messages[messages.length - 1].role !== 'user') {
    return jsonResponse(400, { error: localizedError(language, 'messages') });
  }

  try {
    const contents = messages.map(msg => {
      const parts = [];
      if (msg.image && msg.image.base64 && msg.image.mimeType) {
        parts.push({
          inlineData: {
            mimeType: msg.image.mimeType,
            data: msg.image.base64
          }
        });
      }
      if (typeof msg.text === 'string' && msg.text.trim()) {
        parts.push({ text: msg.text.slice(0, 300_000) });
      } else if (parts.length === 0) {
        parts.push({ text: '...' });
      }
      return {
        role: msg.role === 'model' ? 'model' : 'user',
        parts
      };
    });

    const result = await generateContent(ai, contents, requestedModel, language, assistantName, userName);
    if (!result || !result.text) throw new Error('AI returned an empty response');
    return jsonResponse(200, { text: result.text });
  } catch (error) {
    console.error('AI request failed:', error);
    const status = [429, 503].includes(error.status) ? 503 : 502;
    const message = status === 503
      ? localizedError(language, 'busy')
      : [400, 401, 403].includes(error.status)
        ? localizedError(language, 'config')
        : localizedError(language, 'error');
    return jsonResponse(status, { error: message });
  }
};
