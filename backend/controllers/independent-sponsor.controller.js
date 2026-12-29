const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const cloudinary = require('../config/cloudinary');
const stream = require('stream');
const Carousel = require('../models/carousel.model');

const AMOUNT = 5000;
const safeSponsor = s => ({
  id: s.id, name: s.name, company_name: s.company_name, email: s.email,
  status: s.status, paid_until: s.paid_until, image_url: s.image_url,
  destination_url: s.destination_url, created_at: s.created_at,
  subscription_status: s.sumup_subscription_status || null,
  payment_provider: s.payment_provider || null,
  card_last4: s.sumup_payment_instrument_last4 || null
});
const tokenFor = id => jwt.sign({ sponsorId: id, independentSponsor: true }, process.env.JWT_SECRET, { expiresIn: '30d' });

function encryptionKey() {
  const master = String(process.env.SUMUP_TOKEN_ENCRYPTION_KEY || process.env.JWT_SECRET || '').trim();
  if (!master) { const e = new Error('Configure JWT_SECRET ou SUMUP_TOKEN_ENCRYPTION_KEY estável para proteger o cartão salvo.'); e.status = 503; throw e; }
  return crypto.scryptSync(master, 'craque-vision-independent-sponsor-sumup-v1', 32);
}
function encryptToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), ciphertext.toString('hex')].join(':');
}
function decryptToken(value) {
  const [ivHex, tagHex, ciphertextHex] = String(value || '').split(':');
  if (!ivHex || !tagHex || !ciphertextHex) throw new Error('Token SumUp salvo inválido.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextHex, 'hex')), decipher.final()]).toString('utf8');
}

async function sumup(path, options = {}) {
  const key = String(process.env.SUMUP_API_KEY || '').trim();
  if (!key || key.startsWith('sup_pk_')) { const e = new Error('Configure uma chave secreta SumUp válida em SUMUP_API_KEY no backend.'); e.status = 503; throw e; }
  const response = await fetch('https://api.sumup.com' + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = new Error(data.detail || data.error_message || data.message || 'A SumUp recusou a solicitação (HTTP ' + response.status + ').');
    e.status = response.status; throw e;
  }
  return data;
}
async function merchantCode() {
  const configured = String(process.env.SUMUP_MERCHANT_CODE || '').trim();
  if (configured) return configured;
  const profile = await sumup('/v0.1/me');
  const find = (v, d = 0) => {
    if (!v || typeof v !== 'object' || d > 5) return null;
    for (const [k, x] of Object.entries(v)) { if (k.toLowerCase() === 'merchant_code' && typeof x === 'string') return x; const n = find(x, d + 1); if (n) return n; }
    return null;
  };
  const code = find(profile);
  if (!code) { const e = new Error('SUMUP_MERCHANT_CODE não foi encontrado. Configure essa variável no Render.'); e.status = 503; throw e; }
  return code;
}
async function setSponsorActive(sponsorId, checkout, checkoutId) {
  if (checkout.status !== 'PAID' || Number(checkout.amount).toFixed(2) !== AMOUNT.toFixed(2) || checkout.currency !== 'BRL') return false;
  const expected = await pool.query('SELECT checkout_reference FROM independent_sponsor_charges WHERE checkout_id=$1 AND sponsor_id=$2', [checkoutId, sponsorId]);
  if (!expected.rows[0] || checkout.checkout_reference !== expected.rows[0].checkout_reference || checkout.merchant_code !== await merchantCode()) return false;
  const sponsorResult = await pool.query(`UPDATE independent_sponsors
    SET status='active', paid_until=NOW() + INTERVAL '1 month', payment_provider='sumup',
        payment_reference=$1, sumup_subscription_status='active',
        sumup_next_payment_at=NOW() + INTERVAL '1 month', updated_at=NOW()
    WHERE id=$2 RETURNING *`, [checkoutId, sponsorId]);
  const sponsor = sponsorResult.rows[0];
  if (!sponsor) return false;
  await pool.query(`INSERT INTO independent_sponsor_charges (sponsor_id,checkout_id,checkout_reference,amount,status,created_at)
    VALUES ($1,$2,$3,$4,'paid',NOW()) ON CONFLICT (checkout_id) DO UPDATE SET status='paid'`,
  [sponsorId, checkoutId, checkout.checkout_reference, AMOUNT]);
  if (sponsor.image_url && sponsor.destination_url) {
    const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id=$1', [sponsorId]);
    if (existing.rows[0]) await Carousel.update(existing.rows[0].id, { is_active: true, expires_at: sponsor.paid_until });
    else await pool.query(`INSERT INTO carousel (image_url,title,link,sort_order,is_active,sponsor_id,expires_at) VALUES ($1,$2,$3,0,true,$4,$5)`,
      [sponsor.image_url, sponsor.company_name, sponsor.destination_url, sponsorId, sponsor.paid_until]);
  }
  return true;
}

async function chargeSavedCard(sponsor, { initial = false } = {}) {
  const customerId = sponsor.sumup_customer_id;
  const cardToken = decryptToken(sponsor.sumup_payment_token_enc);
  const reference = 'cv-sponsor-' + sponsor.id + '-' + crypto.randomUUID();
  const code = await merchantCode();
  const checkout = await sumup('/v0.1/checkouts', { method: 'POST', body: JSON.stringify({
    checkout_reference: reference, amount: AMOUNT, currency: 'BRL', merchant_code: code,
    description: 'Craque Vision - patrocínio mensal ' + sponsor.company_name,
    customer_id: customerId, purpose: 'CHECKOUT',
    return_url: String(process.env.API_PUBLIC_URL || process.env.APP_URL || 'https://craque-vision-e87w.onrender.com').replace(/\/+$/, '') + '/api/independent-sponsors/sumup/webhook'
  }) });
  if (!checkout.id) throw new Error('A SumUp não retornou o identificador do pagamento.');
  await pool.query(`INSERT INTO independent_sponsor_charges (sponsor_id,checkout_id,checkout_reference,amount,status,created_at)
    VALUES ($1,$2,$3,$4,'processing',NOW()) ON CONFLICT (checkout_id) DO NOTHING`, [sponsor.id, String(checkout.id), reference, AMOUNT]);
  if (initial) await pool.query('UPDATE independent_sponsors SET sumup_initial_charge_checkout_id=$1 WHERE id=$2 AND sumup_initial_charge_checkout_id IS NULL', [String(checkout.id), sponsor.id]);
  try {
    await sumup('/v0.1/checkouts/' + encodeURIComponent(checkout.id), { method: 'PUT', body: JSON.stringify({
      payment_type: 'card', token: cardToken, customer_id: customerId,
      credentials_on_file: { initiator: 'merchant', usage: 'recurring' }
    }) });
  } catch (e) {
    // Confirma o resultado na API antes de marcar a tentativa como falha (a resposta PUT pode perder-se).
    const latest = await sumup('/v0.1/checkouts/' + encodeURIComponent(checkout.id)).catch(() => null);
    if (latest?.status !== 'PAID') {
      await pool.query("UPDATE independent_sponsor_charges SET status='failed', error_message=$1 WHERE checkout_id=$2", [String(e.message).slice(0, 300), String(checkout.id)]);
      if (initial) await pool.query("UPDATE independent_sponsors SET status='pending_payment', sumup_subscription_status='payment_failed', updated_at=NOW() WHERE id=$1", [sponsor.id]);
      throw e;
    }
  }
  const verified = await sumup('/v0.1/checkouts/' + encodeURIComponent(checkout.id));
  if (verified.status === 'PAID') {
    await setSponsorActive(sponsor.id, verified, String(checkout.id));
    return { status: 'active' };
  }
  await pool.query("UPDATE independent_sponsor_charges SET status=$1 WHERE checkout_id=$2", [verified.status === 'FAILED' ? 'failed' : 'processing', String(checkout.id)]);
  return { status: verified.status === 'FAILED' ? 'failed' : 'processing' };
}

exports.createCheckout = async (req, res) => {
  try {
    const sponsor = req.sponsor;
    if (sponsor.status === 'active' && sponsor.paid_until && new Date(sponsor.paid_until) > new Date()) return res.status(409).json({ error: 'Seu patrocínio já está ativo.' });
    if (sponsor.sumup_payment_token_enc && sponsor.sumup_customer_id) {
      const result = await chargeSavedCard(sponsor, { initial: !sponsor.sumup_initial_charge_checkout_id });
      return res.json({ status: result.status });
    }
    const code = await merchantCode();
    const customerId = sponsor.sumup_customer_id || ('cv-independent-sponsor-' + sponsor.id);
    if (!sponsor.sumup_customer_id) {
      try {
        await sumup('/v0.1/customers', { method: 'POST', body: JSON.stringify({ customer_id: customerId, personal_details: { first_name: sponsor.name, email: sponsor.email } }) });
      } catch (e) { if (e.status !== 409) throw e; }
      await pool.query('UPDATE independent_sponsors SET sumup_customer_id=$1 WHERE id=$2', [customerId, sponsor.id]);
    }
    const reference = 'cv-save-' + sponsor.id + '-' + crypto.randomUUID();
    const setup = await sumup('/v0.1/checkouts', { method: 'POST', body: JSON.stringify({
      checkout_reference: reference, amount: 1, currency: 'BRL', merchant_code: code,
      description: 'Autorização para salvar cartão - Craque Vision', customer_id: customerId,
      purpose: 'SETUP_RECURRING_PAYMENT', valid_until: new Date(Date.now() + 30 * 60 * 1000).toISOString()
    }) });
    if (!setup.id) throw new Error('A SumUp não retornou o checkout de autorização do cartão.');
    await pool.query(`UPDATE independent_sponsors SET payment_provider='sumup', sumup_setup_checkout_id=$1,
      sumup_setup_checkout_reference=$2, sumup_subscription_status='setup_pending', updated_at=NOW() WHERE id=$3`, [String(setup.id), reference, sponsor.id]);
    res.json({ checkout_id: String(setup.id), status: 'setup', authorization_amount: 1 });
  } catch (e) { res.status(e.status || 500).json({ error: e.message || 'Não foi possível iniciar o pagamento SumUp.' }); }
};

exports.confirmCheckout = async (req, res) => {
  try {
    const id = String(req.params.checkoutId || '');
    if (!id || id !== String(req.sponsor.sumup_setup_checkout_id || '')) return res.status(404).json({ error: 'Checkout não encontrado para esta conta.' });
    const checkout = await sumup('/v0.1/checkouts/' + encodeURIComponent(id));
    if (checkout.checkout_reference !== req.sponsor.sumup_setup_checkout_reference || checkout.customer_id !== req.sponsor.sumup_customer_id || checkout.merchant_code !== await merchantCode() || checkout.currency !== 'BRL' || checkout.purpose !== 'SETUP_RECURRING_PAYMENT' || Number(checkout.amount).toFixed(2) !== '1.00') {
      return res.status(400).json({ error: 'Os dados de autorização não correspondem à conta.' });
    }
    if (checkout.status !== 'PAID') {
      return res.json({ status: checkout.status === 'FAILED' || checkout.status === 'EXPIRED' ? 'failed' : 'pending' });
    }
    const current = await pool.query('SELECT sumup_initial_charge_checkout_id FROM independent_sponsors WHERE id=$1', [req.sponsor.id]);
    if (current.rows[0]?.sumup_initial_charge_checkout_id) {
      const prior = await sumup('/v0.1/checkouts/' + encodeURIComponent(current.rows[0].sumup_initial_charge_checkout_id));
      if (prior.status === 'PAID') await setSponsorActive(req.sponsor.id, prior, String(prior.id));
      const latest = (await pool.query('SELECT * FROM independent_sponsors WHERE id=$1', [req.sponsor.id])).rows[0];
      return res.json({ status: prior.status === 'PAID' ? 'active' : (prior.status === 'FAILED' ? 'failed' : 'processing'), sponsor: safeSponsor(latest) });
    }
    const cardToken = checkout.payment_instrument?.token;
    if (!cardToken) return res.status(400).json({ error: 'A SumUp não retornou o token do cartão. Confira se a conta aceita tokenização recorrente no Brasil.' });
    const encrypted = encryptToken(cardToken);
    await pool.query(`UPDATE independent_sponsors SET sumup_payment_token_enc=$1,
      sumup_payment_instrument_last4=$2, sumup_subscription_status='tokenized', updated_at=NOW()
      WHERE id=$3 AND sumup_setup_checkout_id=$4`, [encrypted, checkout.payment_instrument?.card?.last_4_digits || null, req.sponsor.id, id]);
    const fresh = (await pool.query('SELECT * FROM independent_sponsors WHERE id=$1', [req.sponsor.id])).rows[0];
    const result = await chargeSavedCard(fresh, { initial: true });
    const updated = (await pool.query('SELECT * FROM independent_sponsors WHERE id=$1', [req.sponsor.id])).rows[0];
    return res.json({ status: result.status, sponsor: safeSponsor(updated) });
  } catch (e) { res.status(e.status || 500).json({ error: e.message || 'Não foi possível confirmar o pagamento SumUp.' }); }
};

exports.sumupWebhook = async (req, res) => {
  try {
    const id = String(req.body?.id || req.body?.checkout_id || '');
    if (!id) return res.sendStatus(204);
    // Notificações SumUp são apenas um sinal: o resultado é sempre validado consultando a API.
    const checkout = await sumup('/v0.1/checkouts/' + encodeURIComponent(id));
    const found = await pool.query('SELECT sponsor_id FROM independent_sponsor_charges WHERE checkout_id=$1', [id]);
    if (!found.rowCount) return res.sendStatus(204);
    if (checkout.status === 'PAID') await setSponsorActive(found.rows[0].sponsor_id, checkout, id);
    else if (['FAILED', 'EXPIRED'].includes(checkout.status)) {
      await pool.query("UPDATE independent_sponsor_charges SET status='failed' WHERE checkout_id=$1", [id]);
      await pool.query("UPDATE independent_sponsors SET status='pending_payment', sumup_subscription_status='payment_failed', updated_at=NOW() WHERE id=$1", [found.rows[0].sponsor_id]);
      await pool.query('UPDATE carousel SET is_active=false WHERE sponsor_id=$1', [found.rows[0].sponsor_id]);
    }
    return res.sendStatus(204);
  } catch (e) { console.error('Webhook SumUp patrocinadores:', e.status || '', e.message); return res.sendStatus(500); }
};

exports.chargeDueSponsors = async () => {
  // Reserva por linha com SKIP LOCKED para impedir dupla cobrança em múltiplas instâncias.
  const client = await pool.connect();
  let due = [];
  try {
    await client.query('BEGIN');
    const rows = await client.query(`SELECT * FROM independent_sponsors
      WHERE status='active' AND paid_until <= NOW() AND sumup_payment_token_enc IS NOT NULL
        AND (sumup_next_payment_at IS NULL OR sumup_next_payment_at <= NOW())
      ORDER BY paid_until LIMIT 10 FOR UPDATE SKIP LOCKED`);
    due = rows.rows;
    for (const sponsor of due) await client.query("UPDATE independent_sponsors SET sumup_next_payment_at=NOW()+INTERVAL '2 hours' WHERE id=$1", [sponsor.id]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
  for (const sponsor of due) {
    try {
      const result = await chargeSavedCard(sponsor);
      if (result.status === 'failed') {
        await pool.query("UPDATE independent_sponsors SET status='pending_payment', paid_until=NULL, sumup_subscription_status='payment_failed', sumup_next_payment_at=NOW()+INTERVAL '1 day', updated_at=NOW() WHERE id=$1", [sponsor.id]);
        await pool.query('UPDATE carousel SET is_active=false WHERE sponsor_id=$1', [sponsor.id]);
      }
    } catch (e) {
      console.error('Renovação SumUp do patrocinador ' + sponsor.id + ':', e.status || '', e.message);
      await pool.query("UPDATE independent_sponsors SET status='pending_payment', paid_until=NULL, sumup_subscription_status='payment_failed', sumup_next_payment_at=NOW()+INTERVAL '1 day', updated_at=NOW() WHERE id=$1", [sponsor.id]).catch(() => {});
      await pool.query('UPDATE carousel SET is_active=false WHERE sponsor_id=$1', [sponsor.id]).catch(() => {});
    }
  }
};

exports.register = async (req, res) => {
  try {
    const { name, company_name, email, password } = req.body;
    if (!name?.trim() || !company_name?.trim() || !email?.trim() || !password || String(password).length < 8) return res.status(400).json({ error: 'Informe responsável, empresa, e-mail e senha com pelo menos 8 caracteres.' });
    const exists = await pool.query('SELECT id FROM independent_sponsors WHERE lower(email)=lower($1)', [email.trim()]);
    if (exists.rows[0]) return res.status(409).json({ error: 'Este e-mail já possui cadastro de patrocinador.' });
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query('INSERT INTO independent_sponsors (name,company_name,email,password_hash) VALUES ($1,$2,lower($3),$4) RETURNING *', [name.trim(), company_name.trim(), email.trim(), hash]);
    const sponsor = result.rows[0];
    res.status(201).json({ message: 'Cadastro criado. Agora conclua a assinatura mensal pela SumUp.', sponsor: safeSponsor(sponsor), token: tokenFor(sponsor.id) });
  } catch (e) { res.status(500).json({ error: 'Não foi possível criar o cadastro de patrocinador.' }); }
};
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE lower(email)=lower($1)', [String(email || '').trim()]);
    const sponsor = result.rows[0];
    if (!sponsor || !(await bcrypt.compare(String(password || ''), sponsor.password_hash))) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    res.json({ sponsor: safeSponsor(sponsor), token: tokenFor(sponsor.id) });
  } catch (e) { res.status(500).json({ error: 'Não foi possível entrar na conta.' }); }
};
exports.authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Entre na sua conta de patrocinador.' });
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    if (!decoded.independentSponsor || !decoded.sponsorId) return res.status(401).json({ error: 'Sessão de patrocinador inválida.' });
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE id=$1', [decoded.sponsorId]);
    if (!result.rows[0]) return res.status(401).json({ error: 'Conta de patrocinador não encontrada.' });
    req.sponsor = result.rows[0]; next();
  } catch (e) { res.status(401).json({ error: 'Sessão expirada. Entre novamente.' }); }
};
exports.me = async (req, res) => res.json({ sponsor: safeSponsor(req.sponsor) });

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream({ folder: 'craque-vision/independent-sponsors', resource_type: 'image' }, (error, result) => error ? reject(error) : resolve(result.secure_url));
    const input = new stream.PassThrough(); input.end(buffer); input.pipe(uploadStream);
  });
}
exports.saveAdvertisement = async (req, res) => {
  try {
    if (req.sponsor.status !== 'active' || !req.sponsor.paid_until || new Date(req.sponsor.paid_until) <= new Date()) return res.status(403).json({ error: 'O anúncio será liberado depois da confirmação do pagamento do patrocínio mensal.' });
    if (!req.file) return res.status(400).json({ error: 'Selecione a imagem da empresa.' });
    let destination;
    try { destination = new URL(String(req.body.destination_url || '').trim()); if (!['http:', 'https:'].includes(destination.protocol)) throw new Error('invalid'); }
    catch { return res.status(400).json({ error: 'Informe um link válido de site, rede social ou WhatsApp.' }); }
    const imageUrl = await uploadToCloudinary(req.file.buffer);
    const title = req.body.title?.trim() || req.sponsor.company_name;
    const saved = await pool.query('UPDATE independent_sponsors SET image_url=$1,destination_url=$2,updated_at=NOW() WHERE id=$3 RETURNING *', [imageUrl, destination.toString(), req.sponsor.id]);
    const sponsor = saved.rows[0];
    const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id=$1', [sponsor.id]);
    const ad = existing.rows[0]
      ? await Carousel.update(existing.rows[0].id, { image_url: imageUrl, title, link: destination.toString(), is_active: true, expires_at: sponsor.paid_until })
      : await pool.query('INSERT INTO carousel (image_url,title,link,sort_order,is_active,sponsor_id,expires_at) VALUES ($1,$2,$3,0,true,$4,$5) RETURNING *', [imageUrl,title,destination.toString(),sponsor.id,sponsor.paid_until]).then(r => r.rows[0]);
    res.json({ message: 'Anúncio atualizado e publicado no carrossel.', sponsor: safeSponsor(sponsor), advertisement: ad });
  } catch (e) { console.error('Erro ao salvar anúncio do patrocinador:', e.message); res.status(500).json({ error: 'Não foi possível salvar o anúncio.' }); }
};
exports.adminList = async (req, res) => {
  try { const result = await pool.query('SELECT id,name,company_name,email,status,paid_until,image_url,destination_url,created_at,sumup_subscription_status,payment_provider,sumup_payment_instrument_last4 FROM independent_sponsors ORDER BY created_at DESC'); res.json(result.rows); }
  catch (e) { res.status(500).json({ error: e.message }); }
};
