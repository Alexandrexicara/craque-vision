const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const test = require('node:test');

process.env.MP_ACCESS_TOKEN = 'unit-test-access-token';
process.env.MP_WEBHOOK_SECRET = 'unit-test-webhook-secret';
process.env.SUMUP_API_KEY = 'unit-test-sumup-secret';

const queries = [];
let tenantFixture = null;
let apiResponses = [];
let providerHandler = null;
const providerRequests = [];
const pool = {
  async query(sql, params = []) {
    queries.push({ sql, params });
    if (sql.startsWith('SELECT id, monthly_price')) {
      return { rows: [{ id: 7, monthly_price: '1000.00' }] };
    }
    if (sql.startsWith('SELECT t.*, u.email AS owner_email')) {
      return { rows: tenantFixture ? [{ ...tenantFixture }] : [] };
    }
    return { rows: [] };
  },
  async connect() {
    return {
      async query(sql, params = []) {
        queries.push({ sql, params });
        return { rows: [] };
      },
      release() {}
    };
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../config/database' && parent?.filename.endsWith('/exclusive-platform-payment.controller.js')) {
    return pool;
  }
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require('../controllers/exclusive-platform-payment.controller');
Module._load = originalLoad;

global.fetch = async (url, options = {}) => {
  providerRequests.push({ url: String(url), options });
  if (providerHandler) return providerHandler(String(url), options);
  return {
    ok: true,
    status: 200,
    async json() {
      const response = apiResponses.shift();
      assert.ok(response, 'unexpected provider API request');
      return response;
    }
  };
};

test.afterEach(() => {
  tenantFixture = null;
  apiResponses = [];
  providerHandler = null;
  providerRequests.length = 0;
  queries.length = 0;
});

function makeRequest({ signatureValid = true } = {}) {
  const id = 'charge-test-001';
  const requestId = 'request-test-001';
  const timestamp = '1700000000';
  const manifest = `id:${id};request-id:${requestId};ts:${timestamp};`;
  const digest = crypto.createHmac('sha256', process.env.MP_WEBHOOK_SECRET)
    .update(manifest)
    .digest('hex');
  const signature = signatureValid ? digest : '0'.repeat(64);
  return {
    method: 'POST',
    body: { type: 'subscription_authorized_payment', data: { id } },
    query: { 'data.id': id },
    headers: {
      'x-signature': `ts=${timestamp},v1=${signature}`,
      'x-request-id': requestId
    }
  };
}

function makeResponse() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
    sendStatus(code) { this.code = code; return this; }
  };
}

function approvedCharge() {
  return {
    id: 'charge-test-001',
    preapproval_id: 'preapproval-test-001',
    transaction_amount: 1000,
    currency_id: 'BRL',
    status: 'processed',
    payment: { status: 'approved' }
  };
}

test('approved recurring invoice clears overdue state', async () => {
  apiResponses = [approvedCharge(), {
    status: 'authorized',
    next_payment_date: '2027-01-21T00:00:00Z'
  }];
  const response = makeResponse();

  await controller.mercadoPagoWebhook(makeRequest(), response);

  assert.equal(response.code, 200);
  assert.ok(queries.some(({ sql }) => sql.includes('mp_overdue_since = NULL')));
  assert.ok(queries.some(({ sql }) => sql.includes('mp_last_payment_at = NOW()')));
});

test('rejected recurring invoice records overdue state', async () => {
  apiResponses = [{
    ...approvedCharge(),
    debit_date: '2026-12-21',
    payment: { status: 'rejected' }
  }];
  const response = makeResponse();

  await controller.mercadoPagoWebhook(makeRequest(), response);

  assert.equal(response.code, 200);
  assert.ok(queries.some(({ sql }) => sql.includes('mp_overdue_since = COALESCE')));
});

test('invalid Mercado Pago signature is rejected before database access', async () => {
  const response = makeResponse();

  await controller.mercadoPagoWebhook(makeRequest({ signatureValid: false }), response);

  assert.equal(response.code, 401);
  assert.equal(queries.length, 0);
});

test('unverifiable pending Mercado Pago subscription does not create another subscription', async () => {
  tenantFixture = {
    id: 17,
    owner_email: 'club@example.test',
    monthly_price: '1000.00',
    mp_status: 'pending',
    mp_preapproval_id: 'preapproval-existing'
  };
  providerHandler = async () => ({
    ok: false,
    status: 503,
    async json() { return { message: 'simulated provider outage' }; }
  });
  const response = makeResponse();

  await controller.createMaintenanceSubscription({ userId: 17 }, response);

  assert.equal(response.code, 503);
  assert.equal(providerRequests.length, 1);
  assert.match(providerRequests[0].url, /\/preapproval\/preapproval-existing$/);
});

test('Mercado Pago retry key is stable for one attempt and changes after prior preapproval', async () => {
  tenantFixture = {
    id: 17,
    owner_email: 'club@example.test',
    monthly_price: '1000.00',
    mp_status: 'not_started',
    mp_preapproval_id: null
  };
  process.env.SUMUP_MERCHANT_CODE = 'unit-test-merchant';
  providerHandler = async () => ({
    ok: true,
    status: 201,
    async json() { return { id: 'preapproval-new', init_point: 'https://example.test/pay', status: 'pending' }; }
  });

  const first = makeResponse();
  await controller.createMaintenanceSubscription({ userId: 17 }, first);
  const firstKey = providerRequests[0].options.headers['X-Idempotency-Key'];

  const retry = makeResponse();
  await controller.createMaintenanceSubscription({ userId: 17 }, retry);
  const retryKey = providerRequests[1].options.headers['X-Idempotency-Key'];

  tenantFixture = { ...tenantFixture, mp_status: 'cancelled', mp_preapproval_id: 'preapproval-previous' };
  const nextAttempt = makeResponse();
  await controller.createMaintenanceSubscription({ userId: 17 }, nextAttempt);
  const nextKey = providerRequests[2].options.headers['X-Idempotency-Key'];

  assert.equal(first.code, 201);
  assert.equal(retry.code, 201);
  assert.equal(nextAttempt.code, 201);
  assert.equal(firstKey, retryKey);
  assert.notEqual(firstKey, nextKey);
});

test('SumUp retry recovers a checkout after a lost create response without creating another', async () => {
  process.env.SUMUP_MERCHANT_CODE = 'unit-test-merchant';
  tenantFixture = {
    id: 23,
    setup_payment_status: 'pending',
    setup_price: '10000.00',
    sumup_checkout_id: null,
    sumup_reference: null
  };
  let createdCheckout = null;
  let createCount = 0;
  providerHandler = async (url, options) => {
    if (url.includes('/v0.1/checkouts?checkout_reference=')) {
      return { ok: true, status: 200, async json() { return createdCheckout ? [createdCheckout] : []; } };
    }
    if (url.endsWith('/v0.1/checkouts') && options.method === 'POST') {
      createCount += 1;
      const body = JSON.parse(options.body);
      createdCheckout = {
        id: 'sumup-checkout-23',
        checkout_reference: body.checkout_reference,
        amount: body.amount,
        currency: body.currency,
        merchant_code: body.merchant_code,
        status: 'PENDING',
        hosted_checkout_url: 'https://example.test/sumup-checkout'
      };
      if (createCount === 1) throw new Error('simulated lost response after remote creation');
      return { ok: true, status: 201, async json() { return createdCheckout; } };
    }
    throw new Error('unexpected SumUp request: ' + url);
  };

  const first = makeResponse();
  await controller.createSetupCheckout({ userId: 23 }, first);
  const second = makeResponse();
  await controller.createSetupCheckout({ userId: 23 }, second);

  assert.equal(first.code, 500);
  assert.equal(second.code, 200);
  assert.equal(second.body.checkout_id, createdCheckout.id);
  assert.equal(second.body.reused, true);
  assert.equal(createCount, 1);
});

test('exclusive admin access returns persisted billing state without provider calls', async () => {
  tenantFixture = {
    id: 7,
    status: 'pending_setup',
    setup_payment_status: 'unpaid',
    setup_price: '10000.00',
    sumup_checkout_id: null,
    monthly_price: '1000.00',
    mp_status: 'not_started',
    mp_overdue_since: null,
    mp_preapproval_id: null,
    mp_next_payment_date: null
  };
  const response = makeResponse();
  await controller.billingStatus({ adminAccessOverride: true, adminAccessRole: 'exclusive_club', userId: 7 }, response);

  assert.equal(response.code, 200);
  assert.equal(response.body.admin_access_override, true);
  assert.equal(response.body.access_waived, true);
  assert.equal(response.body.status, 'pending_setup');
  assert.equal(response.body.activated, false);
  assert.equal(response.body.setup.status, 'unpaid');
  assert.equal(response.body.maintenance.status, 'not_started');
  assert.equal(queries.length, 1);
  assert.match(queries[0].sql, /^SELECT t\./);
  assert.deepEqual(providerRequests, []);
});

test('admin access cannot start either exclusive-club charge', async () => {
  for (const action of [controller.createSetupCheckout, controller.createMaintenanceSubscription]) {
    const response = makeResponse();
    await action({ adminAccessOverride: true, userId: 7 }, response);
    assert.equal(response.code, 403);
    assert.match(response.body.error, /não pode iniciar/i);
  }
  assert.deepEqual(queries, []);
  assert.deepEqual(providerRequests, []);
});
