const assert = require('node:assert/strict');
const test = require('node:test');
const {
  ACCESS_ROLES,
  isAllowedAdminAccessRequest,
  accessRole,
  accessUser
} = require('../middleware/admin-test-session');

test('only the three requested access roles exist', () => {
  assert.deepEqual(Object.keys(ACCESS_ROLES).sort(), ['club', 'exclusive_club', 'scout']);
  assert.equal(accessRole('athlete'), null);
  assert.equal(accessUser({ id: 12 }, 'athlete'), null);
});

test('real read routes needed by scout and club areas are allowlisted', () => {
  for (const path of [
    '/api/scout/favorites',
    '/api/scout/search',
    '/api/scout/athlete/12',
    '/api/athletes/all',
    '/api/athletes/search',
    '/api/athletes/12',
    '/api/videos/featured',
    '/api/videos/12/playback',
    '/api/videos/athlete/12',
    '/api/payments/subscription/status',
    '/api/club-tenants/me'
  ]) assert.equal(isAllowedAdminAccessRequest('GET', path, 'scout'), true, path);
});

test('only profile-specific persistent writes are allowlisted', () => {
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/scout/favorites', 'scout'), true);
  assert.equal(isAllowedAdminAccessRequest('DELETE', '/api/scout/favorites/12', 'club'), true);
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/club-tenants/me', 'exclusive_club'), true);
  assert.equal(isAllowedAdminAccessRequest('PATCH', '/api/club-tenants/me/branding', 'exclusive_club'), true);
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/club-tenants/me/assets/logo', 'exclusive_club'), true);
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/upload/avatar', 'scout'), true);
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/club-tenants/me', 'club'), false);
  assert.equal(isAllowedAdminAccessRequest('POST', '/api/club-tenants/me/assets/logo', 'scout'), false);
  assert.equal(isAllowedAdminAccessRequest('PUT', '/api/scout/favorites', 'scout'), false);
});

test('payment, admin-management and unrelated writes remain blocked', () => {
  for (const role of ['scout', 'club', 'exclusive_club']) {
    for (const [method, path] of [
      ['POST', '/api/payments/subscription'],
      ['POST', '/api/payments/subscription/proof'],
      ['POST', '/api/payments/subscription/sumup'],
      ['POST', '/api/club-tenants/me/setup-checkout'],
      ['POST', '/api/club-tenants/me/maintenance-subscription'],
      ['GET', '/api/admin/users'],
      ['POST', '/api/sponsorship/inbox']
    ]) assert.equal(isAllowedAdminAccessRequest(method, path, role), false, `${role} ${method} ${path}`);
  }
});

test('access identity maps to the selected role without exposing admin email', () => {
  const admin = { id: 7, email: 'admin@example.test', name: 'Admin', user_type: 'admin', avatar: '/avatar.png' };
  const user = accessUser(admin, 'exclusive_club', 31);
  assert.equal(user.user_type, 'club');
  assert.equal(user.club_tenant_id, 31);
  assert.equal(user.admin_access_override, true);
  assert.equal(user.admin_access_role, 'exclusive_club');
  assert.equal(Object.hasOwn(user, 'email'), false);
});
