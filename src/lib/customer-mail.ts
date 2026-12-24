import { Resend } from 'resend';
import { brand } from '@/config/brand';

/** Emails a customer about their own order. Never throws, and says whether it went out, so the team can tell them another way. */
export async function emailCustomer(to: string | null | undefined, subject: string, lines: readonly string[]): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !to) return false;
  try {
    const res = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.RESEND_FROM || `${brand.name} <hello@flowmanic.tech>`,
      to: [to],
      replyTo: brand.supportEmail,
      subject,
      text: [...lines, '', `Questions? Reply to this email.`, brand.name].join('\n'),
    });
    if (res.error) throw new Error(res.error.message);
    return true;
  } catch (err) {
    console.error('[customer-mail] failed:', err instanceof Error ? err.message : 'unknown error');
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

export const readyEmail = () =>
  [
    'Your new resume is ready',
    [
      `Your rewritten resume is in your dashboard: ${dashboard}`,
      '',
      'Read every line before you use it. If something is wrong or missing, tell us within 7 days and we will change it once, free.',
    ],
  ] as const;
