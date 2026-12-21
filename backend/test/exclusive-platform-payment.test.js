const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const test = require('node:test');

process.env.MP_ACCESS_TOKEN = 'unit-test-access-token';
process.env.MP_WEBHOOK_SECRET = 'unit-test-webhook-secret';

const queries = [];
const pool = {
  async query(sql, params = []) {
    queries.push({ sql, params });
    if (sql.startsWith('SELECT id, monthly_price')) {
      return { rows: [{ id: 7, monthly_price: '1000.00' }] };
    }
    return { rows: [] };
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

let apiResponses = [];
global.fetch = async () => ({
  ok: true,
  async json() {
    const response = apiResponses.shift();
    assert.ok(response, 'unexpected provider API request');
    return response;
  }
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
  queries.length = 0;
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
  queries.length = 0;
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
  queries.length = 0;
  apiResponses = [];
  const response = makeResponse();

  await controller.mercadoPagoWebhook(makeRequest({ signatureValid: false }), response);

  assert.equal(response.code, 401);
  assert.equal(queries.length, 0);
});
