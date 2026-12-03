const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/database');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://craque-vision.netlify.app').replace(/\/$/, '');
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Solicitação pública não revela se uma conta existe e não gera um link sem
// um canal seguro de entrega. A liberação do link é feita pelo administrador.
exports.requestReset = async (req, res) => {
  return res.json({
    message: 'Por segurança, solicite ao suporte do Craque Vision a liberação do link de recuperação. O sistema gera e valida o token internamente.'
  });
};

// Gera um token interno, de uso único e validade curta, somente para administrador autenticado.
exports.adminGenerateReset = async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Usuário inválido.' });
    }

    const userResult = await pool.query(
      'SELECT id, email, name FROM users WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [userId]
    );
    if (!userResult.rows.length) {
      return res.status(404).json({ error: 'Usuário ativo não encontrado.' });
    }

    const user = userResult.rows[0];
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
    await pool.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, tokenHash(token), expiresAt]
    );

    const resetUrl = `${FRONTEND_URL}/redefinir-senha?token=${token}`;
    return res.json({
      message: 'Link interno gerado. Confirme a identidade do usuário antes de entregá-lo.',
      resetUrl,
      expiresAt
    });
  } catch (error) {
    console.error('Erro ao gerar link interno de recuperação:', error.message);
    return res.status(500).json({ error: 'Não foi possível gerar o link de recuperação.' });
  }
};

exports.resetPassword = async (req, res) => {
  const client = await pool.connect();
  try {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({ error: 'Link inválido ou expirado. Solicite outro.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 8 caracteres.' });
    }

    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = $1 AND expires_at > NOW()
       FOR UPDATE`,
      [tokenHash(token)]
    );
    if (!found.rows.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Link inválido ou expirado. Solicite outro.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const userId = found.rows[0].user_id;
    await client.query(
      'UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2',
      [hashedPassword, userId]
    );
    await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);
    await client.query('COMMIT');
    return res.json({ message: 'Senha redefinida com sucesso. Entre com sua nova senha.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Erro ao redefinir senha:', error.message);
    return res.status(500).json({ error: 'Não foi possível redefinir a senha.' });
  } finally {
    client.release();
  }
};
