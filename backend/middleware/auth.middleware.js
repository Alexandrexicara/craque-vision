const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const pool = require('../config/database');
const { isAllowedAdminAccessRequest, accessRole, accessUser } = require('./admin-test-session');

function accessPath(req) {
  return `${req.baseUrl || ''}${req.path || ''}`;
}

async function applyAdminAccessOverride(decoded, user, req, res) {
  if (!decoded.adminAccessOverride) return false;
  if (!user || user.user_type !== 'admin' || !accessRole(decoded.accessRole)) {
    res.status(403).json({ error: 'A autorização administrativa não é válida.' });
    return true;
  }
  if (!isAllowedAdminAccessRequest(req.method, accessPath(req), decoded.accessRole)) {
    res.status(403).json({ error: 'Esta operação não está autorizada nesta sessão administrativa.' });
    return true;
  }

  let tenantId = null;
  if (decoded.accessRole === 'exclusive_club') {
    const rawTenantId = decoded.tenantId ?? user.club_tenant_id;
    if (rawTenantId !== null && rawTenantId !== undefined && rawTenantId !== '') {
      tenantId = Number(rawTenantId);
      if (!Number.isSafeInteger(tenantId) || tenantId <= 0) {
        res.status(403).json({ error: 'Ambiente personalizado inválido.' });
        return true;
      }
      const tenant = await pool.query(
        'SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
        [tenantId, user.id]
      );
      if (!tenant.rows[0]) {
        res.status(403).json({ error: 'O ambiente personalizado não pertence à conta administrativa.' });
        return true;
      }
    }
  }

  req.userId = user.id;
  req.user = accessUser(user, decoded.accessRole, tenantId);
  req.adminAccessOverride = true;
  req.adminAccessRole = decoded.accessRole;
  req.adminAccessTenantId = tenantId;
  return true;
}

exports.authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token não fornecido' });
    }

    const decoded = jwt.verify(authHeader.substring(7), process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user) return res.status(401).json({ error: 'Usuário não encontrado' });

    if (decoded.adminAccessOverride) {
      if (await applyAdminAccessOverride(decoded, user, req, res)) {
        if (res.headersSent) return;
        return next();
      }
    }
    if (decoded.adminTestSession) return res.status(401).json({ error: 'Sessão antiga inválida. Inicie novamente pelo painel administrativo.' });

    req.userId = decoded.userId;
    req.user = user;
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') return res.status(401).json({ error: 'Token expirado' });
    if (error.name === 'JsonWebTokenError') return res.status(401).json({ error: 'Token inválido' });
    return res.status(500).json({ error: error.message });
  }
};

exports.authorize = (...userTypes) => {
  return (req, res, next) => {
    if (!req.user || !userTypes.includes(req.user.user_type)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    next();
  };
};

exports.optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const decoded = jwt.verify(authHeader.substring(7), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId);
      if (decoded.adminAccessOverride) {
        if (!isAllowedAdminAccessRequest(req.method, accessPath(req), decoded.accessRole)) return next();
        if (await applyAdminAccessOverride(decoded, user, req, res)) {
          if (res.headersSent) return;
          return next();
        }
      }
      if (!decoded.adminTestSession && user) {
        req.userId = decoded.userId;
        req.user = user;
      }
    }
    return next();
  } catch (error) {
    return next();
  }
};
