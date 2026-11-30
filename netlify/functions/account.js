const { jsonResponse } = require('./_shared.cjs');
const {
  authenticateWithGoogle,
  getAccount,
  migrateLegacyAccount,
  normalizeEmail,
  parseBody,
  resendLoginVerification,
  readSession,
  sessionCookie,
  signSession,
  startAccountRegistration,
  startLoginVerification,
  verifyAccountRegistration,
  verifyLoginVerification,
  toPublicUser
} = require('./_account-store.cjs');

function responseForError(error) {
  const statuses = {
    auth_not_configured: 503,
    account_storage_not_configured: 503,
    account_storage_failed: 503,
    account_request_failed: 500,
    account_not_found: 404,
    email_exists: 409,
    email_service_not_configured: 503,
    email_delivery_failed: 502,
    invalid_account: 400,
    invalid_credentials: 401,
    invalid_google_credential: 401,
    google_not_configured: 503,
    invalid_verification_code: 400,
    verification_expired: 400,
    verification_attempts_exceeded: 429,
    verification_rate_limited: 429,
    lockout_active: 429
  };
  return jsonResponse(statuses[error] || 500, { error: error || 'account_request_failed' });
}

async function accountResponse(event, user) {
  const session = await signSession(user.email);
  return jsonResponse(200, { user }, {
    'Cache-Control': 'no-store',
    'Set-Cookie': sessionCookie(event, session)
  });
}

exports.handler = async event => {
  const method = event.httpMethod;
  if (!['GET', 'POST'].includes(method)) {
    return jsonResponse(405, { error: 'method_not_allowed' }, { Allow: 'GET, POST' });
  }

  let body = {};
  if (method === 'POST') {
    try {
      body = parseBody(event);
    } catch {
      return jsonResponse(400, { error: 'invalid_request' });
    }
  }

  try {
    if (method === 'GET' || body.action === 'session') {
      const session = await readSession(event);
      if (!session) return jsonResponse(401, { error: 'not_authenticated' }, { 'Cache-Control': 'no-store' });
      const user = await getAccount(session.email);
      if (!user) return jsonResponse(401, { error: 'not_authenticated' }, { 'Cache-Control': 'no-store' });
      return jsonResponse(200, { user: toPublicUser(user) }, { 'Cache-Control': 'no-store' });
    }

    if (body.action === 'logout') {
      return jsonResponse(200, { success: true }, {
        'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie(event, '')
      });
    }

    let result;
    if (body.action === 'register') {
      result = await startAccountRegistration(body);
      if (result.error) return responseForError(result.error);
      return jsonResponse(200, { pending: true, devCode: result.devCode }, { 'Cache-Control': 'no-store' });
    } else if (body.action === 'verify') {
      result = await verifyAccountRegistration(body);
    } else if (body.action === 'login') {
      result = await startLoginVerification(body);
      if (result.error) return responseForError(result.error);
      return jsonResponse(200, { pending: true, devCode: result.devCode }, { 'Cache-Control': 'no-store' });
    } else if (body.action === 'verify-login') {
      result = await verifyLoginVerification(body);
    } else if (body.action === 'resend-login') {
      result = await resendLoginVerification(body);
      if (result.error) return responseForError(result.error);
      return jsonResponse(200, { pending: true, devCode: result.devCode }, { 'Cache-Control': 'no-store' });
    } else if (body.action === 'migrate') {
      result = await migrateLegacyAccount(body);
    } else if (body.action === 'google') {
      result = await authenticateWithGoogle(body);
    } else {
      return jsonResponse(400, { error: 'invalid_action' });
    }

    if (result.error) return responseForError(result.error);
    if (!normalizeEmail(result.user?.email)) return jsonResponse(500, { error: 'account_request_failed' });
    return await accountResponse(event, result.user);
  } catch (error) {
    const code = ['auth_not_configured', 'account_storage_not_configured'].includes(error.code)
      ? error.code
      : 'account_request_failed';
    console.error('Account request failed:', code);
    return responseForError(code);
  }
};
