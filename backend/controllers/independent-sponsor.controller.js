const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const cloudinary = require('../config/cloudinary');
const stream = require('stream');
const Carousel = require('../models/carousel.model');

const FRONTEND_URL = () => String(process.env.FRONTEND_URL || 'https://craque-vision.netlify.app').replace(/\\/+$/, '');
const safeSponsor = (s) => ({
  id: s.id, name: s.name, company_name: s.company_name, email: s.email,
  status: s.status, paid_until: s.paid_until, image_url: s.image_url,
  destination_url: s.destination_url, created_at: s.created_at,
  subscription_status: s.stripe_subscription_status || null
});
const tokenFor = (id) => jwt.sign({ sponsorId: id, independentSponsor: true }, process.env.JWT_SECRET, { expiresIn: '30d' });

async function stripeRequest(endpoint, params, method = 'POST') {
  const secret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secret || !secret.startsWith('sk_')) {
    const e = new Error('O Stripe não está configurado no backend Craque Vision (STRIPE_SECRET_KEY).');
    e.status = 503; throw e;
  }
  const response = await fetch('https://api.stripe.com/v1/' + endpoint, {
    method,
    headers: {
      Authorization: 'Bearer ' + secret,
      ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
    },
    ...(method === 'POST' ? { body: params.toString() } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = new Error(data.error?.message || 'O Stripe recusou a solicitação.');
    e.status = response.status; throw e;
  }
  return data;
}

async function syncSubscription(sponsorId, subscription, customerId) {
  const status = subscription.status;
  const paidUntil = subscription.current_period_end
    ? new Date(subscription.current_period_end * 1000)
    : null;
  const active = ['active', 'trialing'].includes(status) && paidUntil && paidUntil > new Date();
  const localStatus = active ? 'active' : (['canceled', 'incomplete_expired', 'unpaid'].includes(status) ? 'expired' : 'pending_payment');
  const updated = await pool.query(`
    UPDATE independent_sponsors
    SET status = $1, paid_until = $2, payment_provider = 'stripe',
        payment_reference = $3, stripe_customer_id = COALESCE($4, stripe_customer_id),
        stripe_subscription_id = $3, stripe_subscription_status = $5, updated_at = NOW()
    WHERE id = $6 RETURNING *
  `, [localStatus, active ? paidUntil : null, subscription.id, customerId || null, status, sponsorId]);
  if (!updated.rows[0]) return;
  const sponsor = updated.rows[0];
  if (!active) {
    await pool.query('UPDATE carousel SET is_active = false WHERE sponsor_id = $1', [sponsorId]);
  } else if (sponsor.image_url && sponsor.destination_url) {
    const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id = $1', [sponsorId]);
    if (existing.rows[0]) {
      await Carousel.update(existing.rows[0].id, { is_active: true, expires_at: paidUntil });
    } else {
      await pool.query(`INSERT INTO carousel (image_url,title,link,sort_order,is_active,sponsor_id,expires_at)
        VALUES ($1,$2,$3,0,true,$4,$5)`, [sponsor.image_url, sponsor.company_name, sponsor.destination_url, sponsorId, paidUntil]);
    }
  }
}

exports.createCheckout = async (req, res) => {
  try {
    const sponsor = req.sponsor;
    if (sponsor.status === 'active' && sponsor.paid_until && new Date(sponsor.paid_until) > new Date()) {
      return res.status(409).json({ error: 'Seu patrocínio já está ativo.' });
    }
    const params = new URLSearchParams();
    params.set('mode', 'subscription');
    params.set('success_url', FRONTEND_URL() + '/patrocinador?stripe=success&session_id={CHECKOUT_SESSION_ID}');
    params.set('cancel_url', FRONTEND_URL() + '/patrocinador?stripe=cancel');
    params.set('customer_email', sponsor.email);
    params.set('client_reference_id', String(sponsor.id));
    params.set('metadata[sponsor_id]', String(sponsor.id));
    params.set('subscription_data[metadata][sponsor_id]', String(sponsor.id));
    params.set('line_items[0][quantity]', '1');
    params.set('line_items[0][price_data][currency]', 'brl');
    params.set('line_items[0][price_data][unit_amount]', '500000');
    params.set('line_items[0][price_data][recurring][interval]', 'month');
    params.set('line_items[0][price_data][product_data][name]', 'Patrocínio independente Craque Vision');
    params.set('line_items[0][price_data][product_data][description]', 'Divulgação de empresa no carrossel Craque Vision - assinatura mensal');
    const session = await stripeRequest('checkout/sessions', params);
    if (!session.url) throw new Error('O Stripe não retornou o endereço do checkout.');
    await pool.query(`UPDATE independent_sponsors SET payment_provider='stripe', stripe_checkout_session_id=$1, updated_at=NOW() WHERE id=$2`, [session.id, sponsor.id]);
    res.json({ url: session.url, session_id: session.id });
  } catch (e) { res.status(e.status || 500).json({ error: e.message || 'Não foi possível abrir o checkout Stripe.' }); }
};

function verifyStripeSignature(rawBody, header, secret) {
  if (!secret || !Buffer.isBuffer(rawBody) || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map(x => x.split('=', 2)));
  if (!parts.t || !parts.v1 || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const signed = parts.t + '.' + rawBody.toString('utf8');
  const expected = crypto.createHmac('sha256', secret).update(signed).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(parts.v1, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

exports.stripeWebhook = async (req, res) => {
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secret) return res.status(503).send('Webhook Stripe não configurado.');
  if (!verifyStripeSignature(req.body, req.headers['stripe-signature'], secret)) {
    return res.status(400).send('Assinatura Stripe inválida.');
  }
  try {
    const event = JSON.parse(req.body.toString('utf8'));
    const object = event.data?.object || {};
    let sponsorId = Number(object.metadata?.sponsor_id || object.client_reference_id || 0);
    if (!sponsorId && object.subscription) {
      const found = await pool.query('SELECT id FROM independent_sponsors WHERE stripe_subscription_id=$1', [object.subscription]);
      sponsorId = Number(found.rows[0]?.id || 0);
    }
    if (!sponsorId && object.id && event.type.startsWith('customer.subscription.')) {
      const found = await pool.query('SELECT id FROM independent_sponsors WHERE stripe_subscription_id=$1', [object.id]);
      sponsorId = Number(found.rows[0]?.id || 0);
    }
    if (sponsorId) {
      if (event.type === 'checkout.session.completed' && object.mode === 'subscription' && object.subscription) {
        const subscription = await stripeRequest('subscriptions/' + object.subscription, null, 'GET');
        await syncSubscription(sponsorId, subscription, object.customer);
      } else if (event.type.startsWith('customer.subscription.')) {
        await syncSubscription(sponsorId, object, object.customer);
      } else if (event.type === 'invoice.paid' && object.subscription) {
        const subscription = await stripeRequest('subscriptions/' + object.subscription, null, 'GET');
        await syncSubscription(sponsorId, subscription, object.customer);
      } else if (event.type === 'invoice.payment_failed') {
        await pool.query(`UPDATE independent_sponsors SET status='pending_payment', paid_until=NULL,
          stripe_subscription_status='past_due', updated_at=NOW() WHERE id=$1`, [sponsorId]);
        await pool.query('UPDATE carousel SET is_active=false WHERE sponsor_id=$1', [sponsorId]);
      }
    }
    return res.json({ received: true });
  } catch (e) {
    console.error('Erro no webhook Stripe de patrocinador:', e.message);
    return res.status(500).send('Falha ao processar webhook.');
  }
};

exports.register = async (req, res) => {
  try {
    const { name, company_name, email, password } = req.body;
    if (!name?.trim() || !company_name?.trim() || !email?.trim() || !password || String(password).length < 8) {
      return res.status(400).json({ error: 'Informe responsável, empresa, e-mail e senha com pelo menos 8 caracteres.' });
    }
    const exists = await pool.query('SELECT id FROM independent_sponsors WHERE lower(email) = lower($1)', [email.trim()]);
    if (exists.rows[0]) return res.status(409).json({ error: 'Este e-mail já possui cadastro de patrocinador.' });
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(`
      INSERT INTO independent_sponsors (name, company_name, email, password_hash)
      VALUES ($1,$2,lower($3),$4) RETURNING *
    `, [name.trim(), company_name.trim(), email.trim(), hash]);
    const sponsor = result.rows[0];
    res.status(201).json({ message: 'Cadastro criado. Agora conclua a assinatura mensal no Stripe.', sponsor: safeSponsor(sponsor), token: tokenFor(sponsor.id) });
  } catch (e) { res.status(500).json({ error: 'Não foi possível criar o cadastro de patrocinador.' }); }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE lower(email) = lower($1)', [String(email || '').trim()]);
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
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE id = $1', [decoded.sponsorId]);
    if (!result.rows[0]) return res.status(401).json({ error: 'Conta de patrocinador não encontrada.' });
    req.sponsor = result.rows[0]; next();
  } catch (e) { res.status(401).json({ error: 'Sessão expirada. Entre novamente.' }); }
};

exports.me = async (req, res) => res.json({ sponsor: safeSponsor(req.sponsor) });

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: 'craque-vision/independent-sponsors', resource_type: 'image' },
      (error, result) => error ? reject(error) : resolve(result.secure_url)
    );
    const input = new stream.PassThrough(); input.end(buffer); input.pipe(uploadStream);
  });
}

exports.saveAdvertisement = async (req, res) => {
  try {
    if (req.sponsor.status !== 'active' || !req.sponsor.paid_until || new Date(req.sponsor.paid_until) <= new Date()) {
      return res.status(403).json({ error: 'O anúncio será liberado depois da confirmação do pagamento do patrocínio mensal.' });
    }
    if (!req.file) return res.status(400).json({ error: 'Selecione a imagem da empresa.' });
    let destination;
    try {
      destination = new URL(String(req.body.destination_url || '').trim());
      if (!['http:', 'https:'].includes(destination.protocol)) throw new Error('invalid');
    } catch { return res.status(400).json({ error: 'Informe um link válido de site, rede social ou WhatsApp.' }); }
    const imageUrl = await uploadToCloudinary(req.file.buffer);
    const title = req.body.title?.trim() || req.sponsor.company_name;
    const saved = await pool.query(`UPDATE independent_sponsors SET image_url=$1,destination_url=$2,updated_at=NOW() WHERE id=$3 RETURNING *`, [imageUrl, destination.toString(), req.sponsor.id]);
    const sponsor = saved.rows[0];
    const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id=$1', [sponsor.id]);
    const ad = existing.rows[0]
      ? await Carousel.update(existing.rows[0].id, { image_url: imageUrl, title, link: destination.toString(), is_active: true, expires_at: sponsor.paid_until })
      : await pool.query(`INSERT INTO carousel (image_url,title,link,sort_order,is_active,sponsor_id,expires_at) VALUES ($1,$2,$3,0,true,$4,$5) RETURNING *`, [imageUrl,title,destination.toString(),sponsor.id,sponsor.paid_until]).then(r => r.rows[0]);
    res.json({ message: 'Anúncio atualizado e publicado no carrossel.', sponsor: safeSponsor(sponsor), advertisement: ad });
  } catch (e) { console.error('Erro ao salvar anúncio do patrocinador:', e.message); res.status(500).json({ error: 'Não foi possível salvar o anúncio.' }); }
};

exports.adminList = async (req, res) => {
  try {
    const result = await pool.query(`SELECT id,name,company_name,email,status,paid_until,image_url,destination_url,created_at,stripe_subscription_status FROM independent_sponsors ORDER BY created_at DESC`);
    res.json(result.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};
