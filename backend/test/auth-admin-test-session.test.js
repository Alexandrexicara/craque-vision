const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'admin-access-tests-only-secret';
let currentUser = { id: 5, name: 'Admin', email: 'admin@example.test', user_type: 'admin', club_tenant_id: null };
let tenantOwnership = true;
const fakePool = {
  async query() {
    return { rows: tenantOwnership ? [{ id: 44 }] : [] };
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../models/user.model' && parent?.filename.endsWith('/auth.middleware.js')) {
    return { findById: async () => currentUser };
  }
  if (request === '../config/database' && parent?.filename.endsWith('/auth.middleware.js')) return fakePool;
  return originalLoad.call(this, request, parent, isMain);
};
const { authenticate, optionalAuth } = require('../middleware/auth.middleware');
Module._load = originalLoad;

function makeRequest(method = 'GET', baseUrl = '/api/scout', path = '/favorites', role = 'scout', extra = {}) {
  const token = jwt.sign({
    userId: currentUser.id,
    adminAccessOverride: true,
    accessRole: role,
    tenantId: extra.tenantId ?? null
  }, process.env.JWT_SECRET, { expiresIn: '20m' });
  return { method, baseUrl, path, headers: { authorization: `Bearer ${token}` } };
}

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; }
  };
}

function runAuth(req) {
  const res = makeResponse();
  let nextCalled = false;
  return authenticate(req, res, () => { nextCalled = true; }).then(() => ({ req, res, nextCalled }));
}

function runOptionalAuth(req) {
  const res = makeResponse();
  let nextCalled = false;
  return optionalAuth(req, res, () => { nextCalled = true; }).then(() => ({ req, res, nextCalled }));
}

test('admin access maps identity to selected role without exposing email', async () => {
  currentUser = { id: 5, name: 'Admin', email: 'admin@example.test', user_type: 'admin', club_tenant_id: null };
  const { req, res, nextCalled } = await runAuth(makeRequest());
  assert.equal(res.statusCode, 200);
  assert.equal(nextCalled, true);
  assert.equal(req.adminAccessOverride, true);
  assert.equal(req.adminAccessRole, 'scout');
  assert.equal(req.user.user_type, 'scout');
  assert.equal(req.userId, 5);
  assert.equal(Object.hasOwn(req.user, 'email'), false);
});

test('access session is revoked when database user is no longer an admin', async () => {
  currentUser = { id: 5, name: 'Admin', email: 'admin@example.test', user_type: 'club' };
  const { res, nextCalled } = await runAuth(makeRequest());
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test('real favorite writes are allowed but checkout and payment writes are denied before handlers', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const allowed = await runAuth(makeRequest('POST', '/api/scout', '/favorites'));
  assert.equal(allowed.res.statusCode, 200);
  assert.equal(allowed.nextCalled, true);
  for (const [method, baseUrl, path] of [
    ['POST', '/api/payments', '/subscription'],
    ['POST', '/api/club-tenants', '/me/setup-checkout'],
    ['PUT', '/api/scout', '/favorites'],
    ['DELETE', '/api/admin', '/users/10']
  ]) {
    const { res, nextCalled } = await runAuth(makeRequest(method, baseUrl, path));
    assert.equal(res.statusCode, 403, `${method} ${baseUrl}${path}`);
    assert.equal(nextCalled, false);
  }
});

test('exclusive access validates ownership of the admin tenant on every request', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: 44 };
  tenantOwnership = true;
  const allowed = await runAuth(makeRequest('GET', '/api/club-tenants', '/me', 'exclusive_club', { tenantId: 44 }));
  assert.equal(allowed.res.statusCode, 200);
  assert.equal(allowed.nextCalled, true);
  assert.equal(allowed.req.user.club_tenant_id, 44);

  tenantOwnership = false;
  const denied = await runAuth(makeRequest('GET', '/api/club-tenants', '/me', 'exclusive_club', { tenantId: 44 }));
  assert.equal(denied.res.statusCode, 403);
  assert.equal(denied.nextCalled, false);
  tenantOwnership = true;
});

test('read paths outside the allowlist are denied', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const { res, nextCalled } = await runAuth(makeRequest('GET', '/api/sponsorship', '/inbox'));
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test('expired access token is rejected', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const token = jwt.sign({ userId: currentUser.id, adminAccessOverride: true, accessRole: 'scout' }, process.env.JWT_SECRET, { expiresIn: '-1s' });
  const req = { method: 'GET', baseUrl: '/api/scout', path: '/favorites', headers: { authorization: `Bearer ${token}` } };
  const { res, nextCalled } = await runAuth(req);
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('legacy simulated session token cannot fall through as a normal admin token', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const token = jwt.sign({ userId: currentUser.id, adminTestSession: true, testRole: 'scout' }, process.env.JWT_SECRET, { expiresIn: '20m' });
  const req = { method: 'GET', baseUrl: '/api/scout', path: '/favorites', headers: { authorization: `Bearer ${token}` } };
  const { res, nextCalled } = await runAuth(req);
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('optional public route ignores admin-access token outside allowlist', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const { req, res, nextCalled } = await runOptionalAuth(makeRequest('GET', '/api/public', '/featured'));
  assert.equal(res.statusCode, 200);
  assert.equal(nextCalled, true);
  assert.equal(req.user, undefined);
});

test('optional video route receives authorized real access identity', async () => {
  currentUser = { id: 5, name: 'Admin', user_type: 'admin', club_tenant_id: null };
  const { req, res, nextCalled } = await runOptionalAuth(makeRequest('GET', '/api/videos', '/public/featured'));
  assert.equal(res.statusCode, 200);
  assert.equal(nextCalled, true);
  assert.equal(req.adminAccessOverride, true);
  assert.equal(req.user.user_type, 'scout');
});
