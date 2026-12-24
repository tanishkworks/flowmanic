import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import { fakeSupabase } from './fake-supabase';

process.env.RAZORPAY_KEY_ID = 'rzp_live_key';
process.env.RAZORPAY_TEST_KEY_ID = 'rzp_test_key';
process.env.RAZORPAY_TEST_KEY_SECRET = 'test-secret';
process.env.ADMIN_EMAILS = 'Boss@T.test';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.RAZORPAY_KEY_SECRET = 'key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'hook-secret';

const load = async () => ({
  ...(await import('../src/lib/payments/razorpay')),
  ...(await import('../src/lib/payments/webhook')),
  ...(await import('../src/lib/payments/fulfillment')),
  ...(await import('../src/lib/payments/adapter')),
});

const hmac = (text: string, secret: string) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const USER = randomUUID();
const PAY = 'pay_AbCdEf123456';
const RZP = 'order_AbCdEf123456';

function setup(order: Record<string, unknown> = {}) {
  const id = randomUUID();
  const fake = fakeSupabase(
    {
      orders: [
        {
          id, user_id: USER, plan_slug: 'auto_apply_400', amount_inr: 399, currency: 'INR', coupon_code: 'TEN',
          payment_provider: 'razorpay', provider_order_id: RZP, provider_payment_id: null, intake_data: {}, status: 'created', ...order,
        },
      ],
      service_fulfillments: [],
      campaigns: [],
    },
    { service_fulfillments: 'order_id' },
  );
  const campaignsFor: string[] = [];
  const ensureCampaign = async (fulfillmentId: string) => {
    campaignsFor.push(fulfillmentId);
    if (!fake.tables.campaigns.some((c) => c.fulfillment_id === fulfillmentId)) {
      fake.tables.campaigns.push({ id: randomUUID(), fulfillment_id: fulfillmentId, status: 'running', stop_reason: null });
    }
  };
  return { id, ...fake, ensureCampaign, campaignsFor, order: () => fake.tables.orders[0] };
}

const payment = (over: Record<string, unknown> = {}) => ({
  id: PAY, order_id: RZP, amount: 39900, currency: 'INR', status: 'captured', captured: true, amount_refunded: 0, refund_status: null, ...over,
});
const apiReturning = (body: unknown, status = 200, calls: { url: string; init?: RequestInit }[] = []) =>
  (async (url: any, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return Response.json(body, { status });
  }) as typeof fetch;

async function confirm(s: ReturnType<typeof setup>, over: Record<string, string> = {}, fetchFn = apiReturning(payment())) {
  const m = await load();
  return m.confirmRazorpayPayment(
    { userId: USER, orderId: s.id, paymentId: PAY, signature: hmac(`${RZP}|${PAY}`, 'key-secret'), ...over },
    { admin: s.db, fetchFn, fulfil: (p) => m.markOrderPaidAndCreateFulfillment(p, { admin: s.db, ensureCampaign: s.ensureCampaign }) },
  );
}

async function hook(s: ReturnType<typeof setup>, event: string, p: Record<string, unknown> = {}, secret = 'hook-secret', tamper = '') {
  const m = await load();
  const body = JSON.stringify({ entity: 'event', event, payload: { payment: { entity: payment(p) } } });
  const alerts: string[] = [];
  const res = await m.handlePaymentWebhook(
    new Request('https://x.test/hook', { method: 'POST', headers: { 'x-razorpay-signature': hmac(body, secret) }, body: body + tamper }),
    { adapter: m.getPaymentAdapter('razorpay'), admin: s.db, notify: (t) => alerts.push(t), ensureCampaign: s.ensureCampaign },
  );
  return { status: res.status, body: (await res.json()) as Record<string, any>, alerts };
}

beforeEach(() => {
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'hook-secret';
});

test('the order is created in paise from the server price', async () => {
  const { createRazorpayCheckout } = await load();
  const calls: { url: string; init?: RequestInit }[] = [];
  const input = { orderId: randomUUID(), planSlug: 'resume_remake', planName: 'Resume rewrite', amountInr: 499, currency: 'INR', userId: USER, userEmail: 'a@t.test', returnUrl: '' } as const;
  const out = await createRazorpayCheckout(input, apiReturning({ id: RZP, amount: 49900, currency: 'INR' }, 200, calls));
  const sent = JSON.parse(String(calls[0].init?.body));
  assert.equal(calls[0].url, 'https://api.razorpay.com/v1/orders');
  assert.equal(sent.amount, 49900);
  assert.equal(sent.receipt, input.orderId);
  assert.ok(sent.receipt.length <= 40);
  assert.equal(out.razorpay?.orderId, RZP);
  assert.ok(!JSON.stringify(out).includes('key-secret'));

  // Coming back to pay reuses the stored order
  await createRazorpayCheckout({ ...input, providerOrderId: RZP }, async () => assert.fail('no second order'));
  // Gateway trouble is explained without its details
  await assert.rejects(createRazorpayCheckout(input, apiReturning({ error: { description: 'secret detail' } }, 500)), /No money was taken/);
});

test('Razorpay stays closed until all three keys are set, and never falls back to UPI', async () => {
  const { isPaymentConfigured } = await load();
  assert.equal(isPaymentConfigured(), true);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal(isPaymentConfigured('https://pay.example'), false);
});

test('a real payment unlocks the order once and creates one campaign', async () => {
  const s = setup();
  const r = await confirm(s);
  assert.equal(r.httpStatus, 200);
  assert.equal(r.body.status, 'paid');
  assert.ok(r.newlyPaid);
  assert.equal(s.order().status, 'paid');
  assert.equal(s.order().provider_payment_id, PAY);
  const again = await confirm(s);
  assert.equal(again.httpStatus, 200);
  assert.equal(again.newlyPaid, undefined);
  await hook(s, 'order.paid');
  await hook(s, 'payment.captured');
  assert.equal(s.tables.service_fulfillments.length, 1);
  assert.equal(s.tables.campaigns.length, 1);
  assert.equal(s.rpcCalls.length, 1, 'coupon counted once');
});

test('forged, foreign and mismatched payments are refused', async () => {
  const cases: [string, Record<string, string>, typeof fetch | undefined, number][] = [
    ['forged signature', { signature: hmac(`${RZP}|${PAY}`, 'wrong') }, undefined, 400],
    ['signature for another order', { signature: hmac(`order_other|${PAY}`, 'key-secret') }, undefined, 400],
    ['empty signature', { signature: '' }, undefined, 400],
    ['another user', { userId: randomUUID() }, undefined, 404],
    ['odd payment id', { paymentId: '../orders' }, undefined, 400],
    ['wrong amount', {}, apiReturning(payment({ amount: 100 })), 400],
    ['wrong currency', {}, apiReturning(payment({ currency: 'USD' })), 400],
    ['payment of another order', {}, apiReturning(payment({ order_id: 'order_other' })), 400],
    ['failed payment', {}, apiReturning(payment({ status: 'failed' })), 400],
    ['not captured yet', {}, apiReturning(payment({ status: 'authorized' })), 202],
    ['Razorpay down', {}, apiReturning({}, 503), 202],
  ];
  for (const [name, over, fetchFn, status] of cases) {
    const s = setup();
    const r = await confirm(s, over, fetchFn);
    assert.equal(r.httpStatus, status, name);
    assert.equal(s.order().status, 'created', name);
    assert.equal(s.tables.service_fulfillments.length, 0, name);
  }
});

test('webhook: forged or changed bodies are refused', async () => {
  const s = setup();
  assert.equal((await hook(s, 'order.paid', {}, 'wrong')).status, 401);
  assert.equal((await hook(s, 'order.paid', {}, 'hook-secret', ' ')).status, 401);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal((await hook(s, 'order.paid')).status, 401);
  assert.equal(s.order().status, 'created');
});

test('webhook: wrong amount waits for a person, unknown orders are ignored', async () => {
  const s = setup();
  const short = await hook(s, 'order.paid', { amount: 100 });
  assert.equal(short.status, 200);
  assert.equal(s.order().status, 'pending_verification');
  assert.equal(short.alerts.length, 1);
  assert.equal((await hook(setup(), 'order.paid', { currency: 'USD' })).body.status, 'pending_verification');
  assert.equal((await hook(setup(), 'order.paid', { order_id: 'order_unknown' })).body.ignored, true);
  assert.equal((await hook(setup(), 'payment.failed', { status: 'failed' })).body.ignored, true);
  await hook(s, 'order.paid');
  assert.equal(s.order().status, 'paid');
});

test('a full refund stops the campaign, and a late paid event does not undo it', async () => {
  const s = setup();
  await hook(s, 'order.paid');
  await hook(s, 'refund.processed', { amount_refunded: 10000, refund_status: 'partial' });
  assert.equal(s.order().status, 'paid', 'partial refund keeps the plan');
  await hook(s, 'refund.processed', { id: 'pay_other', amount_refunded: 39900, refund_status: 'full' });
  assert.equal(s.order().status, 'paid', 'refund of another payment');
  await hook(s, 'refund.processed', { captured: false, amount_refunded: 39900, refund_status: 'full' });
  assert.equal(s.order().status, 'paid', 'auto-refund of a payment that never counted');

  s.fail.next = 'campaigns.update';
  assert.equal((await hook(s, 'refund.processed', { amount_refunded: 39900, refund_status: 'full' })).status, 500);
  assert.equal((await hook(s, 'refund.processed', { amount_refunded: 39900, refund_status: 'full' })).status, 200);
  assert.equal(s.order().status, 'refunded');
  assert.equal(s.tables.campaigns[0].status, 'stopped');
  assert.match(s.tables.campaigns[0].stop_reason, /refunded/);

  assert.equal((await hook(s, 'order.paid')).body.ignored, true);
  assert.equal((await confirm(s)).httpStatus, 409);
  assert.equal(s.order().status, 'refunded');
});

test('a campaign problem does not undo the payment', async () => {
  const s = setup();
  s.ensureCampaign = async () => {
    throw new Error('down');
  };
  assert.equal((await hook(s, 'order.paid')).status, 200);
  assert.equal(s.order().status, 'paid');
  assert.equal(s.tables.service_fulfillments.length, 1);
});

test('two tabs cannot store two Razorpay orders', async () => {
  const { saveProviderOrder } = await load();
  const s = setup({ provider_order_id: null });
  assert.equal(await saveProviderOrder(s.db, s.id, 'order_first'), true);
  assert.equal(await saveProviderOrder(s.db, s.id, 'order_second'), false);
  assert.equal(s.order().provider_order_id, 'order_first');
});

test('the older gateway webhook still works', async () => {
  process.env.PAYMENT_WEBHOOK_SECRET = 'old-secret';
  const m = await load();
  const s = setup({ payment_provider: 'custom_gateway', provider_order_id: null });
  const send = async (event: string, amount: number) => {
    const body = JSON.stringify({ event, data: { metadata: { order_id: s.id }, amount } });
    const req = new Request('https://x.test', { method: 'POST', headers: { 'x-webhook-signature': hmac(body, 'old-secret') }, body });
    return m.handlePaymentWebhook(req, { adapter: m.getPaymentAdapter('gateway_api'), admin: s.db, notify: () => {}, ensureCampaign: s.ensureCampaign });
  };
  await send('payment.unpaid', 399);
  assert.equal(s.order().status, 'created');
  await send('payment.paid', 1);
  assert.equal(s.order().status, 'pending_verification');
  await send('payment.paid', 399);
  assert.equal(s.order().status, 'paid');
  await send('payment.failed', 399);
  assert.equal(s.order().status, 'paid');
  await send('payment.refunded', 399);
  assert.equal(s.order().status, 'refunded');
});

test('before opening, only the team can order, with test keys', async () => {
  const { checkoutFor, isCheckoutOpen, createRazorpayCheckout } = await load();
  assert.equal(isCheckoutOpen(), false);
  assert.equal(checkoutFor('someone@t.test'), null);
  assert.equal(checkoutFor(undefined), null);
  assert.equal(checkoutFor('boss@t.test'), 'test');
  const calls: { url: string; init?: RequestInit }[] = [];
  const input = { orderId: randomUUID(), planSlug: 'resume_remake', planName: 'Resume rewrite', amountInr: 499, currency: 'INR', userId: USER, userEmail: 'boss@t.test', returnUrl: '', test: true } as const;
  const out = await createRazorpayCheckout(input, apiReturning({ id: RZP, amount: 49900, currency: 'INR' }, 200, calls));
  assert.equal(out.razorpay?.keyId, 'rzp_test_key');
  assert.equal(out.provider, 'razorpay_test');
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, `Basic ${Buffer.from('rzp_test_key:test-secret').toString('base64')}`);
});

test('test keys can never pay for a real order, and live keys never for a test one', async () => {
  const real = setup();
  assert.equal((await confirm(real, { signature: hmac(`${RZP}|${PAY}`, 'test-secret') })).httpStatus, 400);
  assert.equal(real.order().status, 'created');
  const trial = setup({ payment_provider: 'razorpay_test' });
  assert.equal((await confirm(trial)).httpStatus, 400);
  assert.equal((await confirm(trial, { signature: hmac(`${RZP}|${PAY}`, 'test-secret') })).body.status, 'paid');
});

test('keys in the wrong box keep the shop closed', async () => {
  const { isRazorpayConfigured } = await load();
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
  assert.equal(isRazorpayConfigured(), false);
  process.env.RAZORPAY_KEY_ID = 'rzp_live_key';
  assert.equal(isRazorpayConfigured(), true);
});

test('UPI steps in only when Razorpay has no live keys, and never with a bad UPI ID', async () => {
  const { cleanUpiId } = await import('../src/config/brand');
  assert.equal(cleanUpiId(' some.name@oksbi '), 'some.name@oksbi');
  for (const bad of ['', 'flowmanic@upi', 'FLOWMANIC@UPI', 'name', 'a b@oksbi', 'x@y.com']) assert.equal(cleanUpiId(bad), '');
  const { getPaymentAdapter } = await load();
  const s = await getPaymentAdapter('upi_verified').createCheckoutSession({
    orderId: randomUUID(), planSlug: 'resume_remake', planName: 'Resume rewrite', amountInr: 499, currency: 'INR', userId: USER, userEmail: 'a@t.test', returnUrl: '',
  });
  assert.match(s.upi!.deepLink, /am=499&cu=INR/);
  assert.match(s.upi!.qr, /^data:image\/gif;base64,/);
});
