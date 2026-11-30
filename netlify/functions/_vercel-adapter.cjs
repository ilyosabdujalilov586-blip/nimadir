module.exports = async function runNetlifyHandler(handler, request, response) {
  if (request.method === 'OPTIONS') {
    response.statusCode = 204;
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-Match, Authorization, X-Requested-With, X-Chat-Account');
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.end();
    return;
  }

  const headers = Object.fromEntries(
    Object.entries(request.headers || {}).map(([name, value]) => [
      name.toLowerCase(),
      Array.isArray(value) ? value.join(', ') : String(value || '')
    ])
  );

  let rawBody = request.body;
  if (rawBody === undefined && typeof request.on === 'function') {
    try {
      const chunks = [];
      for await (const chunk of request) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      rawBody = Buffer.concat(chunks).toString('utf8');
    } catch {
      rawBody = '';
    }
  }

  const body = rawBody === undefined
    ? ''
    : typeof rawBody === 'string'
      ? rawBody
      : JSON.stringify(rawBody);

  try {
    const result = await handler({
      httpMethod: request.method,
      headers,
      body,
      isBase64Encoded: false
    });
    response.statusCode = result.statusCode || 500;
    Object.entries(result.headers || {}).forEach(([name, value]) => response.setHeader(name, value));
    response.end(result.body || '');
  } catch (error) {
    console.error('Vercel API function failed:', error);
    response.statusCode = 500;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({ error: 'internal_server_error' }));
  }
};
