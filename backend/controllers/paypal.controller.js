const pool = require('../config/database');

const PLANS = {
  scout_pro: { name: 'Olheiro', amount: 2000, userType: 'scout' },
  elite_club: { name: 'Clube Profissional', amount: 5000, userType: 'club' },
  club_sponsor: { name: 'Clube Patrocinador', amount: 10000, userType: 'club' }
};

const apiBase = () => String(process.env.PAYPAL_MODE || 'sandbox').toLowerCase() === 'live'
  ? 'https://api-m.paypal.com'
  : 'https://api-m.sandbox.paypal.com';

async function accessToken() {
  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim();
  const secret = String(process.env.PAYPAL_CLIENT_SECRET || '').trim();
  if (!clientId || !secret) {
    const error = new Error('PayPal ainda não configurado. Adicione PAYPAL_CLIENT_ID e PAYPAL_CLIENT_SECRET no Render.');
    error.status = 503;
    throw error;
  }
  const auth = Buffer.from(clientId + ':' + secret).toString('base64');
  const response = await fetch(apiBase() + '/v1/oauth2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    const error = new Error('Não foi possível autenticar com o PayPal. Confira as credenciais e o modo configurado.');
    error.status = 502;
    throw error;
  }
  return data.access_token;
}

async function paypalRequest(path, options = {}) {
  const token = await accessToken();
  const response = await fetch(apiBase() + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || data.details?.[0]?.description || 'Falha ao comunicar com o PayPal.');
    error.status = response.status >= 500 ? 502 : response.status;
    throw error;
  }
  return data;
}

function validatePlan(req, planName) {
  const plan = PLANS[planName];
  if (!plan) {
    const error = new Error('Plano inválido.');
    error.status = 400;
    throw error;
  }
  if (req.user?.user_type !== plan.userType) {
    const error = new Error(plan.userType === 'scout'
      ? 'O plano Olheiro é exclusivo para contas de olheiro.'
      : 'Este plano é exclusivo para contas de clube.');
    error.status = 403;
    throw error;
  }
  return plan;
}

async function activateSubscription(orderId, captureId, captureAmount) {
  const result = await pool.query(
    `UPDATE subscriptions
       SET status = 'active',
           payment_status = 'approved',
           payment_id = $2,
           expires_at = NOW() + INTERVAL '30 days',
           updated_at = NOW()
     WHERE paypal_order_id = $1
       AND payment_method = 'paypal'
       AND status = 'pending_payment'
       AND payment_currency = 'EUR'
       AND payment_amount = $3
     RETURNING id, user_id, plan_name, status, payment_status, expires_at`,
    [orderId, captureId || orderId, Number(captureAmount)]
  );
  return result.rows[0] || null;
}

exports.config = (req, res) => {
  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim();
  res.json({
    configured: Boolean(clientId && process.env.PAYPAL_CLIENT_SECRET),
    client_id: clientId || null,
    mode: String(process.env.PAYPAL_MODE || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox',
    currency: 'EUR'
  });
};

exports.createOrder = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'A conta administrativa não pode iniciar cobranças.' });
    const planName = req.body?.plan_name;
    const plan = validatePlan(req, planName);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const created = await pool.query(
      `INSERT INTO subscriptions
        (user_id, plan_name, status, expires_at, payment_id, payment_status, payment_method, payment_currency, payment_amount)
       VALUES ($1, $2, 'pending_payment', $3, NULL, 'pending', 'paypal', 'EUR', $4)
       RETURNING id`,
      [req.userId, planName, expiresAt, plan.amount]
    );
    const subscriptionId = created.rows[0].id;
    try {
      const order = await paypalRequest('/v2/checkout/orders', {
        method: 'POST',
        headers: { 'PayPal-Request-Id': 'craque-sub-' + subscriptionId },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [{
            reference_id: String(subscriptionId),
            custom_id: 'craque_subscription_' + subscriptionId,
            description: 'Craque Vision - ' + plan.name,
            amount: { currency_code: 'EUR', value: plan.amount.toFixed(2) }
          }],
          application_context: {
            brand_name: 'Craque Vision',
            user_action: 'PAY_NOW',
            return_url: String(process.env.FRONTEND_URL || 'https://craque-vision.netlify.app') + '/pagamento?plano=' + encodeURIComponent(planName) + '&paypal=return',
            cancel_url: String(process.env.FRONTEND_URL || 'https://craque-vision.netlify.app') + '/pagamento?plano=' + encodeURIComponent(planName) + '&paypal=cancel'
          }
        })
      });
      if (!order.id) throw new Error('O PayPal não retornou o identificador do pedido.');
      await pool.query('UPDATE subscriptions SET paypal_order_id = $1 WHERE id = $2', [order.id, subscriptionId]);
      return res.json({ order_id: order.id });
    } catch (error) {
      await pool.query("UPDATE subscriptions SET status = 'cancelled', payment_status = 'failed' WHERE id = $1", [subscriptionId]);
      throw error;
    }
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || 'Não foi possível iniciar o checkout PayPal.' });
  }
};

exports.captureOrder = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'A conta administrativa não pode confirmar cobranças.' });
    const orderId = String(req.body?.order_id || '').trim();
    if (!orderId) return res.status(400).json({ error: 'Identificador do pedido PayPal ausente.' });
    const pending = await pool.query(
      `SELECT id, user_id, plan_name, payment_amount, status
         FROM subscriptions
        WHERE paypal_order_id = $1 AND payment_method = 'paypal' AND user_id = $2`,
      [orderId, req.userId]
    );
    if (!pending.rowCount) return res.status(404).json({ error: 'Pedido não encontrado para esta conta.' });
    if (pending.rows[0].status === 'active') {
      return res.json({ status: 'active', message: 'Este pagamento já foi confirmado anteriormente.' });
    }
    if (pending.rows[0].status !== 'pending_payment') {
      return res.status(409).json({ error: 'Esta assinatura não está mais aguardando pagamento.' });
    }

    const order = await paypalRequest('/v2/checkout/orders/' + encodeURIComponent(orderId));
    const purchase = order.purchase_units?.[0];
    if (!purchase || purchase.reference_id !== String(pending.rows[0].id) ||
        purchase.amount?.currency_code !== 'EUR' ||
        Number(purchase.amount?.value) !== Number(pending.rows[0].payment_amount)) {
      return res.status(409).json({ error: 'Os dados do pedido não correspondem à assinatura. Pagamento não liberado.' });
    }
    let captured;
    if (order.status === 'COMPLETED') {
      captured = order;
    } else {
      if (order.status !== 'APPROVED') {
        return res.status(409).json({ error: 'O PayPal ainda não aprovou este pedido.' });
      }
      captured = await paypalRequest('/v2/checkout/orders/' + encodeURIComponent(orderId) + '/capture', {
        method: 'POST',
        headers: { 'PayPal-Request-Id': 'craque-capture-' + orderId },
        body: '{}'
      });
    }
    const capture = captured.purchase_units?.[0]?.payments?.captures?.[0];
    if (captured.status !== 'COMPLETED' || capture?.status !== 'COMPLETED' ||
        capture?.amount?.currency_code !== 'EUR' ||
        Number(capture?.amount?.value) !== Number(pending.rows[0].payment_amount)) {
      return res.status(202).json({ status: 'pending', message: 'O PayPal ainda está processando o pagamento. A assinatura será liberada após a confirmação.' });
    }
    const subscription = await activateSubscription(orderId, capture.id, capture.amount.value);
    return res.json({
      status: subscription ? 'active' : 'already_processed',
      subscription,
      message: 'Pagamento confirmado pelo PayPal.'
    });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || 'Não foi possível confirmar o pagamento PayPal.' });
  }
};

exports.webhook = async (req, res) => {
  try {
    const webhookId = String(process.env.PAYPAL_WEBHOOK_ID || '').trim();
    if (!webhookId) return res.status(503).json({ error: 'Webhook PayPal ainda não configurado.' });
    const headers = req.headers;
    const verification = await paypalRequest('/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      body: JSON.stringify({
        auth_algo: headers['paypal-auth-algo'],
        cert_url: headers['paypal-cert-url'],
        transmission_id: headers['paypal-transmission-id'],
        transmission_sig: headers['paypal-transmission-sig'],
        transmission_time: headers['paypal-transmission-time'],
        webhook_id: webhookId,
        webhook_event: req.body
      })
    });
    if (verification.verification_status !== 'SUCCESS') {
      return res.status(400).json({ error: 'Assinatura do webhook PayPal inválida.' });
    }
    const event = req.body || {};
    if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
      const orderId = event.resource?.supplementary_data?.related_ids?.order_id;
      const captureId = event.resource?.id;
      if (orderId && event.resource?.amount?.currency_code === 'EUR') {
        await activateSubscription(orderId, captureId, event.resource.amount.value);
      }
    }
    if (event.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
      const orderId = event.resource?.supplementary_data?.related_ids?.order_id;
      if (orderId) {
        await pool.query(
          `UPDATE subscriptions SET status = 'cancelled', payment_status = 'refunded', updated_at = NOW()
            WHERE paypal_order_id = $1 AND payment_method = 'paypal'`,
          [orderId]
        );
      }
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error('PayPal webhook:', error.message);
    return res.status(500).json({ error: 'Falha ao processar notificação PayPal.' });
  }
};
