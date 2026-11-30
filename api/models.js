const { createAi, jsonResponse, modelIds, models } = require('../netlify/functions/_shared.cjs');

const defaultModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

module.exports = (request, response) => {
  if (request.method === 'OPTIONS') {
    response.statusCode = 204;
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.end();
    return;
  }

  if (request.method !== 'GET') {
    const result = jsonResponse(405, { error: 'Faqat GET so‘rovi qo‘llab-quvvatlanadi.' }, { Allow: 'GET' });
    response.statusCode = result.statusCode;
    Object.entries(result.headers).forEach(([name, value]) => response.setHeader(name, value));
    response.end(result.body);
    return;
  }

  const ready = Boolean(createAi());
  const result = jsonResponse(200, {
    models,
    defaultModel: modelIds.has(defaultModel) ? defaultModel : models[0].id,
    error: ready ? undefined : 'Server sozlamalarida GEMINI_API_KEY o‘rnatilmagan.'
  }, { 'Cache-Control': 'no-store' });
  response.statusCode = result.statusCode;
  Object.entries(result.headers).forEach(([name, value]) => response.setHeader(name, value));
  response.end(result.body);
};
