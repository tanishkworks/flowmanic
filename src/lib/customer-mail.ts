import { Resend } from 'resend';
import { within } from '@/lib/timeout';
import { brand } from '@/config/brand';
import { logError } from '@/lib/log';

/** Emails a customer about their own order. Never throws, and says whether it went out, so the team can tell them another way. */
export async function emailCustomer(to: string | null | undefined, subject: string, lines: readonly string[]): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !to) return false;
  try {
    const res = await within(10_000, 'Resend', new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.RESEND_FROM || `${brand.name} <hello@flowmanic.tech>`,
      to: [to],
      replyTo: brand.supportEmail,
      subject,
      text: [...lines, '', `Questions? Reply to this email.`, brand.name].join('\n'),
    }));
    if (res.error) throw new Error(res.error.message);
    return true;
  } catch (err) {
    logError('customer-mail', 'failed', err);
    return false;
  }
}

const dashboard = `${brand.url.replace(/\/$/, '')}/dashboard`;

export const paidEmail = (orderId: string, planName: string, amount: string, hasResume: boolean) =>
  [
    `We have your payment: ${planName}, ${amount}`,
    [
      `Your payment of ${amount} is confirmed. Order ${orderId.slice(0, 8)}, ${planName}.`,
      '',
      hasResume
        ? `Your files will be in your dashboard within ${brand.remakeTurnaroundHours} hours: ${dashboard}`
        : `We still need your current resume. Upload it in your dashboard, under My details. We deliver within ${brand.remakeTurnaroundHours} hours of getting it: ${dashboard}`,
      '',
      'If you change your mind before we start, email us within 24 hours for a full refund.',
    ],
  ] as const;

export const receivedEmail = (orderId: string, planName: string, amount: string, reference: string) =>
  [
    `We are checking your payment: ${planName}, ${amount}`,
    [
      `You sent us the payment reference ${reference} for order ${orderId.slice(0, 8)}, ${planName}, ${amount}.`,
      '',
      `A person matches it with our bank account within ${brand.paymentCheckHours} hours. We email you when that is done. Please do not pay again.`,
      '',
      `You can see the order in your dashboard: ${dashboard}?tab=orders`,
    ],
  ] as const;

export interface ClosedOrder {
  id: string;
  slug: string;
  plan: string;
  amount: string;
  reference: string | null;
}

export const rejectedEmail = (o: ClosedOrder) =>
  [
    'We could not find your payment',
    [
      `We looked for your payment of ${o.amount} for order ${o.id.slice(0, 8)}, ${o.plan}${o.reference ? `, with the reference ${o.reference}` : ''}, and did not find it in our bank account.`,
      '',
      'If you paid, please do not pay again. One wrong digit is enough for us to miss it. Copy the 12-digit reference (UTR) from the payment in your UPI app and send it here:',
      `${brand.url.replace(/\/$/, '')}/checkout/${o.slug}?order=${o.id}`,
      '',
      'If the money left your account and you cannot fix it there, reply with a screenshot of the payment.',
    ],
  ] as const;

export const refundedEmail = (o: ClosedOrder) =>
  [
    `We sent back your ${o.amount}`,
    [
      `We refunded ${o.amount} for order ${o.id.slice(0, 8)}, ${o.plan}. The order is closed.`,
      '',
      'It goes to the account you paid from. Your bank decides how many working days it takes to show up.',
    ],
  ] as const;

export const readyEmail = (withJobs = false) =>
  [
    withJobs ? 'Your new resume and LinkedIn text are ready' : 'Your new resume is ready',
    [
      withJobs
        ? `Your rewritten resume and your new LinkedIn headline and About are in your dashboard, under Setup: ${dashboard}?tab=setup`
        : `Your rewritten resume is in your dashboard: ${dashboard}`,
      ...(withJobs ? ['', 'Next: open the resume, check it and approve it there. Your 30 days of matched jobs start after that.'] : []),
      '',
      'Read every line before you use it. If something is wrong or missing, tell us within 7 days and we will change it once, free.',
    ],
  ] as const;
