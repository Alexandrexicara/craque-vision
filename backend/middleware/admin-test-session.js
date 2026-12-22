const ACCESS_ROLES = Object.freeze({
  scout: { userType: 'scout', label: 'Olheiro' },
  club: { userType: 'club', label: 'Clube normal' },
  exclusive_club: { userType: 'club', label: 'Clube personalizado' }
});

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_READ_PATHS = [
  /^\/api\/scout\/favorites$/,
  /^\/api\/scout\/(?:search|athlete\/\d+)$/,
  /^\/api\/athletes\/(?:all|search|\d+)$/,
  /^\/api\/videos\/(?:featured|public\/featured|\d+|\d+\/playback|\d+\/(?:likes|like-status)|athlete\/\d+)$/,
  /^\/api\/payments\/subscription\/status$/,
  /^\/api\/club-tenants\/me(?:\/billing-status)?$/
];

const ALLOWED_ROLE_WRITES = [
  { roles: ['scout', 'club', 'exclusive_club'], method: 'POST', path: /^\/api\/scout\/favorites$/ },
  { roles: ['scout', 'club', 'exclusive_club'], method: 'DELETE', path: /^\/api\/scout\/favorites\/\d+$/ },
  { roles: ['scout', 'club', 'exclusive_club'], method: 'POST', path: /^\/api\/videos\/like$/ },
  { roles: ['scout', 'club', 'exclusive_club'], method: 'DELETE', path: /^\/api\/videos\/like\/\d+$/ },
  { roles: ['scout', 'club', 'exclusive_club'], method: 'POST', path: /^\/api\/upload\/avatar$/ },
  { roles: ['exclusive_club'], method: 'POST', path: /^\/api\/club-tenants\/me$/ },
  { roles: ['exclusive_club'], method: 'PATCH', path: /^\/api\/club-tenants\/me\/branding$/ },
  { roles: ['exclusive_club'], method: 'POST', path: /^\/api\/club-tenants\/me\/assets\/(?:logo|cover|sponsor)$/ }
];

function normalizePath(path) {
  return String(path || '').split('?')[0].replace(/\/+$/, '') || '/';
}

function accessRole(role) {
  return ACCESS_ROLES[role] || null;
}

function isAllowedAdminAccessRequest(method, path, role) {
  const normalizedMethod = String(method || '').toUpperCase();
  const normalizedPath = normalizePath(path);
  if (SAFE_METHODS.has(normalizedMethod)) return ALLOWED_READ_PATHS.some(pattern => pattern.test(normalizedPath));
  return ALLOWED_ROLE_WRITES.some(rule => rule.method === normalizedMethod && rule.roles.includes(role) && rule.path.test(normalizedPath));
}

function accessUser(adminUser, role, tenantId = null) {
  const roleInfo = accessRole(role);
  if (!roleInfo) return null;
  return {
    id: adminUser.id,
    name: adminUser.name,
    user_type: roleInfo.userType,
    avatar: adminUser.avatar || null,
    club_tenant_id: role === 'exclusive_club' ? (tenantId || adminUser.club_tenant_id || null) : null,
    admin_access_override: true,
    admin_access_role: role
  };
}

module.exports = {
  ACCESS_ROLES,
  isAllowedAdminAccessRequest,
  accessRole,
  accessUser
};
