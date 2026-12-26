import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { clientIp } from '@/lib/http';
import { escapeHtml } from '@/lib/notify';
import { getPaymentAdapter } from '@/lib/payments/adapter';
import { GET as slots } from '@/app/api/slots/route';
import { POST as webhook } from '@/app/api/payments/webhook/route';
import { POST as createOrder } from '@/app/api/payments/create-order/route';

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

/** A request that fails the test when somebody reads what is in it. */
function unread(path: string) {
  const req = new Request(`https://site.test${path}`, { method: 'POST', body: '{}' });
  for (const name of ['json', 'text', 'formData', 'arrayBuffer'] as const) {
    Object.defineProperty(req, name, { value: () => assert.fail('The message was read before the check.') });
  }
  return req;
}

test('the visitor cannot choose the address that limits count', () => {
  const ip = (headers: Record<string, string>) => clientIp(new Request('https://site.test', { headers }));
  assert.equal(ip({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2', 'x-real-ip': '2.2.2.2' }), '2.2.2.2');
  assert.equal(ip({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }), '2.2.2.2');
  assert.equal(ip({}), 'unknown');
});

test('text from a form cannot become links or code in an email', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('the places left are not told while the matched jobs plans are closed', async () => {
  assert.equal((await slots()).status, 404);
});

test('a payment message is not read while no secret is set', async () => {
  delete process.env.PAYMENT_WEBHOOK_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal((await webhook(unread('/api/payments/webhook'))).status, 401);
});

test('an order form is not read before the sign-in is checked', async () => {
  assert.ok([401, 503].includes((await createOrder(unread('/api/payments/create-order'))).status));
});

test('a payment in another currency does not count as rupees', async () => {
  const event = async (currency?: string) => {
    const raw = JSON.stringify({ event: 'payment.paid', data: { order_id: 'x', amount_inr: 499, currency } });
    return (await getPaymentAdapter('gateway_api').parsePaymentEvent(raw, new Headers())).currency;
  };
  assert.deepEqual([await event('usd'), await event('INR'), await event()], ['USD', 'INR', undefined]);
});
