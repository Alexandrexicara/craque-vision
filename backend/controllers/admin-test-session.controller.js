const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const { accessRole, accessUser } = require('../middleware/admin-test-session');

const SESSION_TTL_SECONDS = 20 * 60;

exports.create = async (req, res) => {
  try {
    const { role, tenant_id: tenantIdInput } = req.body || {};
    if (!accessRole(role)) return res.status(400).json({ error: 'Perfil de acesso inválido.' });

    let tenantId = role === 'exclusive_club' ? Number(req.user.club_tenant_id) || null : null;
    if (role === 'exclusive_club' && tenantIdInput !== undefined && tenantIdInput !== null && tenantIdInput !== '') {
      tenantId = Number(tenantIdInput);
      if (!Number.isSafeInteger(tenantId) || tenantId <= 0) {
        return res.status(400).json({ error: 'Ambiente exclusivo inválido.' });
      }
    }
    if (role === 'exclusive_club' && tenantId) {
      const result = await pool.query(
        'SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
        [tenantId, req.userId]
      );
      if (!result.rows[0]) return res.status(403).json({ error: 'Só é possível entrar no ambiente personalizado pertencente à sua conta administrativa.' });
    }

    const token = jwt.sign({
      userId: req.userId,
      adminAccessOverride: true,
      accessRole: role,
      tenantId
    }, process.env.JWT_SECRET, { expiresIn: SESSION_TTL_SECONDS });

    return res.status(201).json({
      token,
      expires_in_seconds: SESSION_TTL_SECONDS,
      user: accessUser(req.user, role, tenantId),
      payment_bypass: true,
      persisted_actions: true
    });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível iniciar o acesso administrativo.' });
  }
};
