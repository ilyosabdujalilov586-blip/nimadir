const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const {
  createAi,
  generateContentStream,
  generateImage,
  getLanguage,
  localizedError,
  models,
  normalizeDisplayName
} = require('./netlify/functions/_shared.cjs');
const { handler: accountHandler } = require('./netlify/functions/account.js');
const { handler: chatsHandler } = require('./netlify/functions/chats.js');

const root = __dirname;
require('dotenv').config({ path: path.join(root, '.env') });
const preferredPort = Number(process.env.PORT || 5509);
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ai = createAi();
const modelIds = new Set(models.map(({ id }) => id));
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json'
};
const publicFiles = new Set([
  '/AI.html', '/aloqa.html', '/favicon.svg', '/home.html', '/index.html', '/language.js',
  '/kutubxona.html', '/main.css', '/main.js', '/main-2.js', '/xizmatlar.html',
  '/cursor.css', '/cursor.js', '/pwa.js', '/sw.js', '/manifest.webmanifest'
]);

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function setApiCorsHeaders(request, response) {
  const origin = request.headers.origin;
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-Match, X-Chat-Account');
  response.setHeader('Access-Control-Allow-Credentials', 'true');

  if (!origin || origin === 'null' || origin === 'file://') {
    response.setHeader('Access-Control-Allow-Origin', '*');
    return;
  }

  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
}

async function readJson(request, maxBytes = 25_165_824) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body, 'utf8') > maxBytes) throw new Error('Request body is too large');
  }
  return JSON.parse(body);
}

async function handleAccountApi(request, response, handler) {
  let body = '';
  let parsedBody = {};
  if (request.method !== 'GET') {
    try {
      parsedBody = await readJson(request, 1_048_576);
      body = JSON.stringify(parsedBody);
    } catch {
      sendJson(response, 400, { error: 'invalid_request' });
      return;
    }
  }

  const result = await handler({
    httpMethod: request.method,
    headers: {
      cookie: request.headers.cookie || '',
      'x-chat-account': request.headers['x-chat-account'] || '',
      'x-forwarded-proto': request.headers['x-forwarded-proto'] ||
        (request.socket.encrypted ? 'https' : 'http')
    },
    body
  });
  response.writeHead(result.statusCode, result.headers);
  response.end(result.body);
}

async function handleChat(request, response) {
  if (!ai) {
    sendJson(response, 503, { error: 'Server sozlamalarida API kaliti topilmadi.' });
    return;
  }

  let body;
  try {
    body = await readJson(request);
  } catch {
    sendJson(response, 400, { error: 'So‘rov formati noto‘g‘ri yoki hajmi katta.' });
    return;
  }

  const messages = body?.messages;
  const requestedModel = body?.model || model;
  const language = getLanguage(body?.language);
  const assistantName = normalizeDisplayName(body?.assistantName, 'Ilyos');
  const userName = normalizeDisplayName(body?.userName);
  if (assistantName === null || userName === null) {
    sendJson(response, 400, { error: localizedError(language, 'name') });
    return;
  }
  if (typeof requestedModel !== 'string' || !modelIds.has(requestedModel)) {
    sendJson(response, 400, { error: localizedError(language, 'model') });
    return;
  }

  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 50 ||
      messages.some(message =>
        !message || !['user', 'model'].includes(message.role) ||
        (typeof message.text !== 'string' && !message.image)
      ) || messages[messages.length - 1].role !== 'user') {
    sendJson(response, 400, { error: localizedError(language, 'messages') });
    return;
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

    const stream = generateContentStream(ai, contents, requestedModel, language, assistantName, userName);
    const iterator = stream[Symbol.asyncIterator]();
    const firstChunk = await iterator.next();
    if (firstChunk.done) throw new Error('AI returned an empty response');

    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    response.write(`data: ${JSON.stringify({ text: firstChunk.value })}\n\n`);
    for await (const text of { [Symbol.asyncIterator]: () => iterator }) {
      response.write(`data: ${JSON.stringify({ text })}\n\n`);
    }
    response.write('data: [DONE]\n\n');
    response.end();
  } catch (error) {
    console.error('AI request failed:', error);
    const status = [429, 503].includes(error.status) ? 503 : 502;
    const message = status === 503
      ? localizedError(language, 'busy')
      : [400, 401, 403].includes(error.status)
        ? localizedError(language, 'config')
        : localizedError(language, 'error');
    if (response.headersSent) {
      response.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      response.end();
      return;
    }
    sendJson(response, status, { error: message });
  }
}

async function handleImage(request, response) {
  if (!ai) {
    sendJson(response, 503, { error: 'Server sozlamalarida API kaliti topilmadi.' });
    return;
  }

  let body;
  try {
    body = await readJson(request, 32_768);
  } catch {
    sendJson(response, 400, { error: 'So‘rov formati noto‘g‘ri yoki hajmi katta.' });
    return;
  }

  const language = getLanguage(body?.language);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 8_000) {
    sendJson(response, 400, { error: 'Rasm uchun tavsif bo‘sh yoki juda uzun.' });
    return;
  }

  try {
    const image = await generateImage(ai, prompt);
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    response.end(JSON.stringify(image));
  } catch (error) {
    console.error('Image generation failed:', error);
    const errorStatus = Number(error.status || error.code || error.error?.code);
    if (errorStatus === 429) {
      sendJson(response, 503, {
        error: 'Rasm generatsiyasi API kvotasi tugagan. API kalitning to‘lov/kvota sozlamasini tekshiring.'
      });
      return;
    }
    const status = errorStatus === 429 || errorStatus >= 500 ? 503 : 502;
    const message = status === 503
      ? localizedError(language, 'busy')
      : [400, 401, 403].includes(errorStatus)
        ? localizedError(language, 'config')
        : localizedError(language, 'error');
    sendJson(response, status, { error: message });
  }
}

function startServer(port) {
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, `http://${request.headers.host}`).pathname;
    if (pathname.startsWith('/api/')) {
      setApiCorsHeaders(request, response);
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
    }

    if (pathname === '/api/health' && request.method === 'GET') {
      sendJson(response, ai ? 200 : 503, {
        ready: Boolean(ai),
        error: ai ? undefined : 'Serverda API kaliti sozlanmagan.'
      });
      return;
    }
    if (pathname === '/api/config' && request.method === 'GET') {
      sendJson(response, 200, {
        googleClientId: process.env.GOOGLE_CLIENT_ID || ''
      });
      return;
    }
    if (pathname === '/api/models' && request.method === 'GET') {
      sendJson(response, ai ? 200 : 503, {
        models,
        defaultModel: modelIds.has(model) ? model : models[0].id,
        error: ai ? undefined : 'Serverda API kaliti sozlanmagan.'
      });
      return;
    }
    if (pathname === '/api/chat' && request.method === 'POST') {
      await handleChat(request, response);
      return;
    }
    if (pathname === '/api/image' && request.method === 'POST') {
      await handleImage(request, response);
      return;
    }
    if (pathname === '/api/account' && ['GET', 'POST'].includes(request.method)) {
      await handleAccountApi(request, response, accountHandler);
      return;
    }
    if (pathname === '/api/chats' && ['GET', 'PUT'].includes(request.method)) {
      await handleAccountApi(request, response, chatsHandler);
      return;
    }
    if (pathname.startsWith('/api/')) {
      sendJson(response, 404, { error: 'API endpoint topilmadi.' });
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405);
      response.end();
      return;
    }

    if (pathname === '/') {
      response.writeHead(302, { Location: '/index.html' });
      response.end();
      return;
    }

    const requestedPath = pathname;
    if (pathname.startsWith('/icons/') && !pathname.includes('..')) {
      const filePath = path.join(root, pathname.slice(1));
      try {
        const content = await readFile(filePath);
        response.writeHead(200, {
          'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream'
        });
        response.end(request.method === 'HEAD' ? undefined : content);
      } catch {
        response.writeHead(404);
        response.end('Not found');
      }
      return;
    }
    if (!publicFiles.has(requestedPath)) {
      response.writeHead(404);
      response.end();
      return;
    }
    const filePath = path.join(root, requestedPath.slice(1));

    try {
      const content = await readFile(filePath);
      response.writeHead(200, {
        'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream'
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') {
        response.writeHead(404);
        response.end('Not found');
        return;
      }
      console.error('Static file read failed:', error);
      response.writeHead(500);
      response.end('Internal server error');
    }
  });

  server.on('error', error => {
    if (error.code === 'EADDRINUSE') {
      const fallbackPort = port + 1;
      console.warn(`Port ${port} band; ${fallbackPort} portiga o‘tilmoqda...`);
      startServer(fallbackPort);
      return;
    }
    console.error('Server failed to start:', error);
    process.exitCode = 1;
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`Ilyos server: http://127.0.0.1:${port}/index.html`);
    if (!ai) console.warn('GEMINI_API_KEY sozlanmagan; .env fayliga yangi kalit kiriting.');
  });
}

startServer(preferredPort);
