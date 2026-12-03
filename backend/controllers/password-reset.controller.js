const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/database');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://craque-vision.netlify.app').replace(/\/$/, '');
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'Craque Vision <contato@craquevision.com.br>';
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

async function sendResetEmail(to, resetUrl) {
  if (!process.env.RESEND_API_KEY) {
    const error = new Error('RESEND_API_KEY não configurada no ambiente do backend.');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [to],
      subject: 'Redefinição de senha — Craque Vision',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17202a">
          <h2 style="color:#16a34a">Craque Vision</h2>
          <p>Recebemos uma solicitação para redefinir a senha da sua conta.</p>
          <p><a href="${resetUrl}" style="display:inline-block;padding:13px 20px;background:#16a34a;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">Criar nova senha</a></p>
          <p>Este link expira em 30 minutos e só pode ser usado uma vez.</p>
          <p>Se você não solicitou a alteração, ignore este e-mail. Sua senha continuará a mesma.</p>
        </div>
      `,
      text: `Recebemos uma solicitação para redefinir sua senha do Craque Vision. Acesse o link (válido por 30 minutos e de uso único): ${resetUrl}. Se você não solicitou, ignore este e-mail.`
    })
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.message || result.name || `Falha no envio do e-mail (HTTP ${response.status}).`);
    error.code = 'EMAIL_SEND_FAILED';
    throw error;
  }
  return result;
}

// Resposta pública genérica para não revelar se o endereço possui cadastro.
exports.requestReset = async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const genericMessage = 'Se esse e-mail estiver cadastrado, enviaremos um link para redefinir sua senha. Verifique também a caixa de spam.';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Informe um e-mail válido.' });
  }

  try {
    const userResult = await pool.query(
      'SELECT id, email FROM users WHERE LOWER(email) = $1 AND is_active = TRUE LIMIT 1',
      [email]
    );
    if (!userResult.rows.length) return res.json({ message: genericMessage });

    const user = userResult.rows[0];
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const resetUrl = `${FRONTEND_URL}/redefinir-senha?token=${token}`;

    // Só mantém o token no banco se o provedor aceitar o envio.
    await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
    await pool.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, tokenHash(token), expiresAt]
    );

    try {
      await sendResetEmail(user.email, resetUrl);
    } catch (sendError) {
      await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
      throw sendError;
    }

    return res.json({ message: genericMessage });
  } catch (error) {
    console.error('Erro no envio de recuperação de senha:', error.code || '', error.message);
    if (error.code === 'EMAIL_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'O envio de e-mails ainda não está configurado no servidor.' });
    }
    return res.status(502).json({ error: 'Não foi possível enviar o e-mail de recuperação agora. Tente novamente.' });
  }
};

// Mantido como recurso administrativo de contingência, sem substituir o envio automático.
exports.adminGenerateReset = async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Usuário inválido.' });
    }

    const userResult = await pool.query(
      'SELECT id, email FROM users WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [userId]
    );
    if (!userResult.rows.length) {
      return res.status(404).json({ error: 'Usuário ativo não encontrado.' });
    }

    const user = userResult.rows[0];
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const resetUrl = `${FRONTEND_URL}/redefinir-senha?token=${token}`;

    await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
    await pool.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, tokenHash(token), expiresAt]
    );
    await sendResetEmail(user.email, resetUrl);

    return res.json({ message: 'Link de recuperação enviado ao e-mail cadastrado.', expiresAt });
  } catch (error) {
    console.error('Erro ao enviar recuperação administrativa:', error.code || '', error.message);
    return res.status(500).json({ error: 'Não foi possível enviar o link de recuperação.' });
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
