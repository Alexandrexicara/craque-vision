const crypto = require('crypto');
const pool = require('../config/database');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://craque-vision.netlify.app').replace(/\/$/, '');
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

exports.requestReset = async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
      return res.status(503).json({ error: 'A recuperação de senha ainda não está configurada no servidor. Tente novamente mais tarde.' });
    }

    const userResult = await pool.query(
      'SELECT id, email, name FROM users WHERE LOWER(email) = $1 AND is_active = TRUE LIMIT 1',
      [email]
    );

    // A mesma resposta é usada para e-mails existentes e inexistentes.
    if (userResult.rows.length) {
      const user = userResult.rows[0];
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await pool.query(
        'DELETE FROM password_reset_tokens WHERE user_id = $1',
        [user.id]
      );
      await pool.query(
        'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
        [user.id, tokenHash(token), expiresAt]
      );

      const resetUrl = `${FRONTEND_URL}/redefinir-senha?token=${token}`;
      const safeName = String(user.name || 'Olá').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL,
          to: [user.email],
          subject: 'Redefinição de senha — Craque Vision',
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17202a"><h2>Redefinir sua senha</h2><p>Olá, ${safeName}.</p><p>Recebemos uma solicitação para criar uma nova senha para sua conta Craque Vision.</p><p><a href="${resetUrl}" style="display:inline-block;padding:14px 22px;background:#22c55e;color:#07130b;text-decoration:none;border-radius:8px;font-weight:bold">Criar nova senha</a></p><p>O link expira em 30 minutos e só pode ser usado uma vez. Se você não pediu essa alteração, ignore este e-mail.</p></div>`
        })
      });
      if (!response.ok) {
        const details = await response.text();
        console.error('Falha ao enviar e-mail de redefinição:', response.status, details.slice(0, 300));
        await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
        return res.status(502).json({ error: 'Não foi possível enviar o e-mail agora. Tente novamente mais tarde.' });
      }
    }

    return res.json({ message: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha.' });
  } catch (error) {
    console.error('Erro ao solicitar redefinição de senha:', error.message);
    return res.status(500).json({ error: 'Não foi possível processar a solicitação.' });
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

    const bcrypt = require('bcryptjs');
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
