const crypto = require('crypto');
const pool = require('../config/database');

const API_PUBLIC_URL = () => String(process.env.API_PUBLIC_URL || 'https://craque-vision-e87w.onrender.com').replace(/\/+$/, '');
const FRONTEND_URL = () => String(process.env.FRONTEND_URL || 'https://craque-vision.netlify.app').replace(/\/+$/, '');

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function sumup(path, options = {}) {
  const key = String(process.env.SUMUP_API_KEY || '').trim();
  if (!key || key.startsWith('sup_pk_')) throw fail('Configure uma chave secreta válida em SUMUP_API_KEY no Render.', 503);
  const response = await fetch('https://api.sumup.com' + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw fail(data.detail || data.message || 'A SumUp recusou a operação (HTTP ' + response.status + ').', response.status);
  return data;
}

async function mercadopago(path, options = {}) {
  const token = String(process.env.MP_ACCESS_TOKEN || '').trim();
  if (!token) throw fail('Configure MP_ACCESS_TOKEN no Render com o Access Token de produção da conta da plataforma.', 503);
  const response = await fetch('https://api.mercadopago.com' + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw fail(data.message || data.error || 'O Mercado Pago recusou a operação (HTTP ' + response.status + ').', response.status);
  return data;
}

function verifyMercadoPagoSignature(req, notificationId) {
  const secret = String(process.env.MP_WEBHOOK_SECRET || '').trim();
  if (!secret) return null;
  const signature = String(req.headers['x-signature'] || '');
  const requestId = String(req.headers['x-request-id'] || '');
  if (!signature) return false;
  const parts = {};
  for (const item of signature.split(',')) {
    const [key, value] = item.split('=', 2);
    if (key && value) parts[key.trim()] = value.trim();
  }
  const dataId = String(req.query?.['data.id'] || notificationId || '').toLowerCase();
  const manifest = [
    dataId ? 'id:' + dataId + ';' : '',
    requestId ? 'request-id:' + requestId + ';' : '',
    parts.ts ? 'ts:' + parts.ts + ';' : ''
  ].join('');
  if (!parts.v1 || !manifest) return false;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const receivedBuffer = Buffer.from(parts.v1, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  return receivedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
}

async function getTenant(userId) {
  const result = await pool.query(
    'SELECT t.*, u.email AS owner_email FROM club_tenants t JOIN users u ON u.id = t.owner_user_id WHERE t.owner_user_id = $1 LIMIT 1',
    [userId]
  );
  if (!result.rows[0]) throw fail('Crie primeiro a configuração do clube.', 404);
  return result.rows[0];
}

async function maybeActivate(tenantId) {
  const result = await pool.query(
    `UPDATE club_tenants
       SET status = 'active', suspended_at = NULL
     WHERE id = $1
       AND setup_payment_status = 'paid'
       AND mp_status = 'authorized'
       AND mp_overdue_since IS NULL
       AND (mp_next_payment_date IS NULL OR mp_next_payment_date >= NOW() - INTERVAL '3 days')
       AND LENGTH(TRIM(name)) >= 2
       AND LENGTH(TRIM(slug)) >= 3
       AND status IN ('pending_setup', 'pending_payment', 'suspended')
     RETURNING id, status`,
    [tenantId]
  );
  return result.rows[0] || null;
}

async function settleSetup(checkout) {
  if (!checkout?.id) return false;
  const found = await pool.query(
    `SELECT p.*, t.sumup_reference, t.setup_price
       FROM exclusive_platform_payments p
       JOIN club_tenants t ON t.id = p.tenant_id
      WHERE p.provider = 'sumup' AND p.purpose = 'setup' AND p.external_id = $1
      LIMIT 1`,
    [String(checkout.id)]
  );
  if (!found.rows[0]) return false;
  const payment = found.rows[0];
  if (checkout.status === 'FAILED' || checkout.status === 'EXPIRED') {
    await pool.query("UPDATE exclusive_platform_payments SET status = 'failed', raw_status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'", [payment.id, checkout.status]);
    return true;
  }
  if (checkout.status !== 'PAID') return true;
  const merchantCode = String(process.env.SUMUP_MERCHANT_CODE || checkout.merchant_code || '');
  const valid = Number(checkout.amount).toFixed(2) === Number(payment.amount).toFixed(2) &&
    checkout.currency === payment.currency &&
    checkout.checkout_reference === payment.external_reference &&
    (!process.env.SUMUP_MERCHANT_CODE || checkout.merchant_code === merchantCode);
  if (!valid) {
    await pool.query("UPDATE exclusive_platform_payments SET status = 'review', raw_status = 'mismatch', updated_at = NOW() WHERE id = $1", [payment.id]);
    return true;
  }
  await pool.query("UPDATE exclusive_platform_payments SET status = 'completed', raw_status = 'PAID', updated_at = NOW() WHERE id = $1 AND status <> 'completed'", [payment.id]);
  await pool.query("UPDATE club_tenants SET setup_payment_status = 'paid' WHERE id = $1", [payment.tenant_id]);
  await maybeActivate(payment.tenant_id);
  return true;
}

async function refreshSetup(tenant) {
  if (tenant.setup_payment_status !== 'paid' && tenant.sumup_checkout_id) {
    const checkout = await sumup('/v0.1/checkouts/' + encodeURIComponent(tenant.sumup_checkout_id));
    await settleSetup(checkout);
  }
}

async function refreshMaintenance(tenant) {
  if (!tenant.mp_preapproval_id || !['pending', 'authorized'].includes(tenant.mp_status)) return;
  const preapproval = await mercadopago('/preapproval/' + encodeURIComponent(tenant.mp_preapproval_id));
  const next = preapproval.next_payment_date || preapproval.auto_recurring?.next_payment_date || null;
  await pool.query(
    'UPDATE club_tenants SET mp_status = $1, mp_next_payment_date = $2 WHERE id = $3',
    [preapproval.status || 'pending', next, tenant.id]
  );
  if (preapproval.status === 'authorized') await maybeActivate(tenant.id);
  if (['cancelled', 'paused'].includes(preapproval.status)) {
    await pool.query("UPDATE club_tenants SET status = 'suspended', suspended_at = COALESCE(suspended_at, NOW()) WHERE id = $1 AND status = 'active'", [tenant.id]);
  }
}

async function findOrCreateSetupCheckout(tenant, merchantCode, amount) {
  let reference = tenant.sumup_reference || ('cvclub-setup-' + tenant.id + '-' + (tenant.sumup_checkout_id || 'initial'));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const listed = await sumup('/v0.1/checkouts?checkout_reference=' + encodeURIComponent(reference));
    const existing = Array.isArray(listed)
      ? listed.find((item) => item.checkout_reference === reference)
      : null;
    if (existing) {
      if (['PENDING', 'PAID'].includes(existing.status)) return { checkout: existing, reference, reused: true };
      if (!['FAILED', 'EXPIRED'].includes(existing.status)) throw fail('A SumUp retornou um estado de checkout desconhecido.', 502);
      reference = 'cvclub-setup-' + tenant.id + '-' + crypto.createHash('sha256').update(reference + ':' + existing.id).digest('hex').slice(0, 12);
      continue;
    }

    try {
      const checkout = await sumup('/v0.1/checkouts', {
        method: 'POST',
        body: JSON.stringify({
          checkout_reference: reference,
          amount,
          currency: 'BRL',
          merchant_code: merchantCode,
          description: 'Craque Vision - Implantação da plataforma exclusiva',
          return_url: API_PUBLIC_URL() + '/api/club-tenants/payments/sumup/webhook',
          redirect_url: FRONTEND_URL() + '/clube/configuracao?setup_payment=return',
          hosted_checkout: { enabled: true }
        })
      });
      return { checkout, reference, reused: false };
    } catch (error) {
      // SumUp documents 409 for an existing checkout with the same unique parameters.
      // Loop once more to retrieve that checkout by its stable reference.
      if (error.status !== 409) throw error;
    }
  }
  throw fail('Não foi possível reconciliar o checkout existente da SumUp. Tente novamente.', 503);
}

function maintenanceIdempotencyKey(tenant) {
  const attemptBase = tenant.mp_preapproval_id || 'initial';
  return crypto.createHash('sha256').update('cvclub-maintenance-' + tenant.id + '-' + attemptBase).digest('hex');
}

exports.createSetupCheckout = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'O acesso administrativo não pode iniciar uma cobrança de implantação.' });
    const tenant = await getTenant(req.userId);
    if (tenant.setup_payment_status === 'paid') return res.status(409).json({ error: 'A implantação já está paga.' });
    const merchantCode = String(process.env.SUMUP_MERCHANT_CODE || '').trim();
    const profile = merchantCode ? null : await sumup('/v0.1/me');
    const findCode = (obj, depth = 0) => {
      if (!obj || typeof obj !== 'object' || depth > 5) return null;
      for (const [key, value] of Object.entries(obj)) {
        if (key.toLowerCase() === 'merchant_code' && typeof value === 'string') return value;
        const nested = findCode(value, depth + 1);
        if (nested) return nested;
      }
      return null;
    };
    const code = merchantCode || findCode(profile);
    if (!code) throw fail('Configure SUMUP_MERCHANT_CODE no Render. A chave foi autenticada, mas o estabelecimento não foi identificado.', 503);
    const amount = Number(tenant.setup_price || 10000);
    const { checkout, reference, reused } = await findOrCreateSetupCheckout(tenant, code, amount);
    if (!checkout.id || !checkout.hosted_checkout_url || checkout.checkout_reference !== reference ||
        Number(checkout.amount).toFixed(2) !== amount.toFixed(2) || checkout.currency !== 'BRL' || checkout.merchant_code !== code) {
      throw fail('A SumUp retornou dados de checkout incompatíveis; o pagamento não foi iniciado.', 502);
    }
    if (!['PENDING', 'PAID'].includes(checkout.status)) throw fail('A SumUp não retornou um checkout pendente ou pago.', 502);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO exclusive_platform_payments (tenant_id, provider, purpose, external_id, external_reference, amount, currency, status)
         VALUES ($1, 'sumup', 'setup', $2, $3, $4, 'BRL', 'pending')
         ON CONFLICT (provider, external_id) DO UPDATE SET external_reference = EXCLUDED.external_reference, amount = EXCLUDED.amount, status = 'pending', updated_at = NOW()`,
        [tenant.id, String(checkout.id), reference, Number(tenant.setup_price || 10000)]
      );
      await client.query("UPDATE club_tenants SET sumup_checkout_id = $1, sumup_reference = $2, status = 'pending_payment' WHERE id = $3", [String(checkout.id), reference, tenant.id]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
    if (checkout.status === 'PAID') {
      await settleSetup(checkout);
      return res.json({ message: 'A implantação já está paga.', checkout_id: String(checkout.id), reused: true });
    }
    return res.status(reused ? 200 : 201).json({ checkout_url: checkout.hosted_checkout_url, checkout_id: String(checkout.id), amount, currency: 'BRL', reused });
  } catch (error) {
    console.error('Exclusive setup checkout:', error.message);
    return res.status(error.status || 500).json({ error: error.message || 'Não foi possível criar o pagamento de implantação.' });
  }
};

exports.createMaintenanceSubscription = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'O acesso administrativo não pode iniciar uma assinatura recorrente.' });
    const tenant = await getTenant(req.userId);
    if (tenant.mp_status === 'authorized' && tenant.mp_preapproval_id) {
      const current = await mercadopago('/preapproval/' + encodeURIComponent(tenant.mp_preapproval_id));
      if (current.status === 'authorized') return res.json({ status: 'authorized', message: 'A manutenção mensal já está autorizada.' });
    }
    if (tenant.mp_preapproval_id && tenant.mp_status === 'pending') {
      try {
        const pending = await mercadopago('/preapproval/' + encodeURIComponent(tenant.mp_preapproval_id));
        if (pending.status === 'pending' && pending.init_point) {
          return res.json({ authorization_url: pending.init_point, preapproval_id: String(pending.id), amount: Number(tenant.monthly_price || 1000), currency: 'BRL', status: 'pending', reused: true });
        }
      } catch (_) {
        throw fail('Não foi possível confirmar a assinatura pendente. Tente novamente mais tarde; não foi criada outra cobrança.', 503);
      }
    }
    const payerEmail = String(tenant.owner_email || '').trim();
    if (!payerEmail) throw fail('O cadastro do clube precisa ter um e-mail válido para a assinatura.', 400);
    const reference = 'cvclub-maintenance-' + tenant.id;
    const preapproval = await mercadopago('/preapproval', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': maintenanceIdempotencyKey(tenant) },
      body: JSON.stringify({
        reason: 'Craque Vision - Manutenção mensal da plataforma exclusiva',
        external_reference: String(tenant.id),
        payer_email: payerEmail,
        back_url: FRONTEND_URL() + '/clube/configuracao?maintenance=return',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: Number(tenant.monthly_price || 1000),
          currency_id: 'BRL'
        },
        status: 'pending'
      })
    });
    if (!preapproval.id || !preapproval.init_point) throw fail('O Mercado Pago não retornou o link de autorização da assinatura.', 502);
    await pool.query(
      `INSERT INTO exclusive_platform_payments (tenant_id, provider, purpose, external_id, external_reference, amount, currency, status, raw_status)
       VALUES ($1, 'mercadopago', 'maintenance', $2, $3, $4, 'BRL', 'pending', $5)
       ON CONFLICT (provider, external_id) DO UPDATE SET status = 'pending', raw_status = EXCLUDED.raw_status, updated_at = NOW()`,
      [tenant.id, String(preapproval.id), reference + '-' + String(preapproval.id), Number(tenant.monthly_price || 1000), preapproval.status || 'pending']
    );
    await pool.query("UPDATE club_tenants SET mp_preapproval_id = $1, mp_status = $2 WHERE id = $3", [String(preapproval.id), preapproval.status || 'pending', tenant.id]);
    return res.status(201).json({ authorization_url: preapproval.init_point, preapproval_id: String(preapproval.id), amount: Number(tenant.monthly_price || 1000), currency: 'BRL', status: preapproval.status || 'pending' });
  } catch (error) {
    console.error('Exclusive maintenance subscription:', error.message);
    return res.status(error.status || 500).json({ error: error.message || 'Não foi possível criar a assinatura mensal.' });
  }
};

exports.billingStatus = async (req, res) => {
  try {
    if (req.adminAccessOverride) {
      if (req.adminAccessRole !== 'exclusive_club') return res.status(403).json({ error: 'O estado financeiro pertence ao perfil de clube personalizado.' });
      const tenant = await getTenant(req.userId);
      const nextDate = tenant.mp_next_payment_date ? new Date(tenant.mp_next_payment_date).toISOString() : null;
      return res.json({
        status: tenant.status,
        setup: { status: tenant.setup_payment_status, amount: Number(tenant.setup_price), provider: 'SumUp', checkout_id: tenant.sumup_checkout_id || null },
        maintenance: { status: tenant.mp_status, overdue: Boolean(tenant.mp_overdue_since), amount: Number(tenant.monthly_price), provider: 'Mercado Pago', preapproval_id: tenant.mp_preapproval_id || null, next_payment_date: nextDate },
        activated: tenant.status === 'active',
        admin_access_override: true,
        access_waived: true
      });
    }
    let tenant = await getTenant(req.userId);
    await refreshSetup(tenant);
    tenant = await getTenant(req.userId);
    await refreshMaintenance(tenant);
    tenant = await getTenant(req.userId);
    const nextDate = tenant.mp_next_payment_date ? new Date(tenant.mp_next_payment_date).toISOString() : null;
    return res.json({
      status: tenant.status,
      setup: { status: tenant.setup_payment_status, amount: Number(tenant.setup_price), provider: 'SumUp', checkout_id: tenant.sumup_checkout_id || null },
      maintenance: { status: tenant.mp_status, overdue: Boolean(tenant.mp_overdue_since), amount: Number(tenant.monthly_price), provider: 'Mercado Pago', preapproval_id: tenant.mp_preapproval_id || null, next_payment_date: nextDate },
      activated: tenant.status === 'active'
    });
  } catch (error) {
    console.error('Exclusive billing status:', error.message);
    return res.status(error.status || 500).json({ error: error.message || 'Não foi possível consultar a situação financeira.' });
  }
};

exports.sumupWebhook = async (req, res) => {
  try {
    const checkoutId = String(req.body?.id || req.body?.checkout_id || req.query?.id || req.query?.checkout_id || '');
    if (!checkoutId) return res.sendStatus(204);
    const checkout = await sumup('/v0.1/checkouts/' + encodeURIComponent(checkoutId));
    const handled = await settleSetup(checkout);
    if (!handled) return res.sendStatus(204);
    if (req.method === 'GET') return res.redirect(FRONTEND_URL() + '/clube/configuracao?setup_payment=return');
    return res.sendStatus(204);
  } catch (error) {
    console.error('Exclusive SumUp webhook:', error.message);
    return res.status(500).json({ error: 'Falha ao confirmar pagamento da implantação.' });
  }
};

exports.mercadoPagoWebhook = async (req, res) => {
  try {
    const topic = String(req.body?.type || req.body?.topic || req.query?.type || req.query?.topic || '');
    const id = String(req.query?.['data.id'] || req.body?.data?.id || req.query?.id || '');
    if (!id) return res.sendStatus(200);
    const signatureValid = verifyMercadoPagoSignature(req, id);
    if (signatureValid === null) return res.status(503).json({ error: 'Configure MP_WEBHOOK_SECRET no Render para validar as notificações do Mercado Pago.' });
    if (!signatureValid) return res.sendStatus(401);

    // Faturas de assinatura: consultar /authorized_payments/{id} na API oficial.
    if (topic === 'subscription_authorized_payment') {
      const charge = await mercadopago('/authorized_payments/' + encodeURIComponent(id));
      const tenantResult = await pool.query(
        'SELECT id, monthly_price FROM club_tenants WHERE mp_preapproval_id = $1 LIMIT 1',
        [String(charge.preapproval_id)]
      );
      if (!tenantResult.rows[0]) return res.sendStatus(200);
      const tenant = tenantResult.rows[0];
      const validCharge = Number(charge.transaction_amount).toFixed(2) === Number(tenant.monthly_price).toFixed(2) &&
        charge.currency_id === 'BRL';
      if (!validCharge) {
        await pool.query("UPDATE club_tenants SET mp_status = 'review' WHERE id = $1", [tenant.id]);
        return res.sendStatus(200);
      }
      const paymentStatus = charge.payment?.status || '';
      if (paymentStatus === 'approved') {
        const preapprovalState = await mercadopago('/preapproval/' + encodeURIComponent(charge.preapproval_id));
        await pool.query(
          'UPDATE club_tenants SET mp_last_payment_at = NOW(), mp_overdue_since = NULL, mp_status = $1, mp_next_payment_date = $2 WHERE id = $3',
          [preapprovalState.status || 'authorized', preapprovalState.next_payment_date || null, tenant.id]
        );
        await maybeActivate(tenant.id);
      } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(paymentStatus)) {
        await pool.query(
          'UPDATE club_tenants SET mp_overdue_since = COALESCE(mp_overdue_since, $1) WHERE id = $2',
          [charge.debit_date || new Date().toISOString(), tenant.id]
        );
      }
      return res.sendStatus(200);
    }

    // Pagamentos: consultar /v1/payments/{id} na API oficial.
    if (topic === 'payment' || req.body?.action?.startsWith?.('payment.')) {
      const payment = await mercadopago('/v1/payments/' + encodeURIComponent(id));
      if (!payment.preapproval_id) return res.sendStatus(200);
      if (payment.status !== 'approved') {
        if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(payment.status)) {
          const overdueTenant = await pool.query('SELECT id FROM club_tenants WHERE mp_preapproval_id = $1 LIMIT 1', [String(payment.preapproval_id)]);
          if (overdueTenant.rows[0]) await pool.query('UPDATE club_tenants SET mp_overdue_since = COALESCE(mp_overdue_since, NOW()) WHERE id = $1', [overdueTenant.rows[0].id]);
        }
        return res.sendStatus(200);
      }
      const tenantResult = await pool.query(
        'SELECT id, monthly_price FROM club_tenants WHERE mp_preapproval_id = $1 LIMIT 1',
        [String(payment.preapproval_id)]
      );
      if (!tenantResult.rows[0]) return res.sendStatus(200);
      const tenant = tenantResult.rows[0];
      const validPayment = Number(payment.transaction_amount).toFixed(2) === Number(tenant.monthly_price).toFixed(2) &&
        payment.currency_id === 'BRL';
      if (!validPayment) {
        await pool.query("UPDATE club_tenants SET mp_status = 'review' WHERE id = $1", [tenant.id]);
        return res.sendStatus(200);
      }
      const preapprovalState = await mercadopago('/preapproval/' + encodeURIComponent(payment.preapproval_id));
      await pool.query(
        'UPDATE club_tenants SET mp_last_payment_at = NOW(), mp_overdue_since = NULL, mp_status = $1, mp_next_payment_date = $2 WHERE id = $3',
        [preapprovalState.status || 'authorized', preapprovalState.next_payment_date || null, tenant.id]
      );
      await maybeActivate(tenant.id);
      return res.sendStatus(200);
    }

    const preapproval = await mercadopago('/preapproval/' + encodeURIComponent(id));
    const tenantId = Number(preapproval.external_reference);
    if (!Number.isInteger(tenantId) || tenantId <= 0) return res.sendStatus(200);
    const tenantResult = await pool.query('SELECT id, monthly_price FROM club_tenants WHERE id = $1 LIMIT 1', [tenantId]);
    if (!tenantResult.rows[0]) return res.sendStatus(200);
    const validAmount = Number(preapproval.auto_recurring?.transaction_amount).toFixed(2) === Number(tenantResult.rows[0].monthly_price).toFixed(2) &&
      preapproval.auto_recurring?.currency_id === 'BRL';
    if (!validAmount) {
      await pool.query("UPDATE club_tenants SET mp_status = 'review' WHERE id = $1", [tenantId]);
      return res.sendStatus(200);
    }
    await pool.query(
      'UPDATE club_tenants SET mp_preapproval_id = $1, mp_status = $2, mp_next_payment_date = $3 WHERE id = $4',
      [String(preapproval.id), preapproval.status || 'pending', preapproval.next_payment_date || null, tenantId]
    );
    await pool.query(
      `UPDATE exclusive_platform_payments SET status = $1, raw_status = $2, updated_at = NOW()
        WHERE tenant_id = $3 AND provider = 'mercadopago' AND external_id = $4`,
      [preapproval.status === 'authorized' ? 'authorized' : 'pending', preapproval.status || 'pending', tenantId, String(preapproval.id)]
    );
    if (preapproval.status === 'authorized') await maybeActivate(tenantId);
    if (['cancelled', 'paused'].includes(preapproval.status)) {
      await pool.query("UPDATE club_tenants SET status = 'suspended', suspended_at = COALESCE(suspended_at, NOW()) WHERE id = $1 AND status = 'active'", [tenantId]);
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error('Mercado Pago webhook:', error.message);
    return res.status(500).json({ error: 'Falha ao processar notificação do Mercado Pago.' });
  }
};
