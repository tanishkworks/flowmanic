'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { uploadProblem } from '@/lib/supabase/upload-problem';
import { applicationsOpen, brand, EXPERIENCE_LEVELS, formatInr, isPlanOpen, planMap, type PlanConfig } from '@/config/brand';
import type { CreateCheckoutSessionResult } from '@/lib/payments/types';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

type RazorpayInfo = NonNullable<CreateCheckoutSessionResult['razorpay']>;
type RazorpayWindow = { open: () => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayWindow;
  }
}

/** Loads Razorpay's script the first time someone is ready to pay, never on other pages. */
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => (window.Razorpay ? resolve() : reject(new Error('blocked')));
    script.onerror = () => {
      script.remove();
      reject(new Error('blocked'));
    };
    document.head.appendChild(script);
  });
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface CheckoutClientProps {
  plan: PlanConfig;
  remainingSlots: number;
  slotCap: number;
  paymentsOpen: boolean;
  /** No more rewrites can be promised in time right now. */
  full: boolean;
  /** An order the customer already placed and has come back to pay. */
  resume?: { orderId: string; checkout: CreateCheckoutSessionResult; /** The reference we could not find. */ rejected?: string; /** Why this order cannot be paid now. */ noNewPayment?: 'full' | 'offer' } | null;
}

export default function CheckoutClient({ plan, remainingSlots, slotCap, paymentsOpen, full, resume }: CheckoutClientProps) {
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('');
  const [locations, setLocations] = useState('Bengaluru, Pune, Remote');
  const [couponCode, setCouponCode] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);

  // Sent with the order, so pressing the button twice or trying again after a lost connection cannot make two orders
  const requestKey = useRef('');
  const uploaded = useRef<{ file: File; path: string } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // After order creation in Mode C (upi_verified)
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(resume?.orderId ?? null);
  const [checkoutInfo, setCheckoutInfo] = useState<CreateCheckoutSessionResult | null>(resume?.checkout ?? null);
  const [utr, setUtr] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofLoading, setProofLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payStatus, setPayStatus] = useState<'paid' | 'confirming' | null>(null);

  const configured = isSupabaseConfigured();
  const soldOut = plan.applicationsTarget > 0 && remainingSlots <= 0;
  const openingSoon = !isPlanOpen(plan);
  const closed = !configured || !paymentsOpen || soldOut || openingSoon || full;

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUserId(data.user.id);
        setUserEmail(data.user.email || '');
        supabase
          .from('profiles')
          .select('full_name, whatsapp_number, experience_level, target_roles, preferred_locations')
          .eq('id', data.user.id)
          .maybeSingle()
          .then(({ data: profile }) => {
            if (profile?.full_name) setFullName(profile.full_name);
            if (profile?.whatsapp_number) setWhatsapp(profile.whatsapp_number);
            if (profile?.experience_level) setExperienceLevel(profile.experience_level);
            if (profile?.target_roles?.length) setTargetRole(profile.target_roles.join(', '));
            if (profile?.preferred_locations?.length) setLocations(profile.preferred_locations.join(', '));
          });
      }
    });
  }, []);

  async function onCreateOrder(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!configured) {
      setError('Checkout is not open yet. Please check back soon.');
      return;
    }

    if (!userId) {
      setError('Please sign in or create an account before placing an order.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      let resumePath: string | null = null;

      if (resumeFile && uploaded.current?.file === resumeFile) {
        resumePath = uploaded.current.path;
      } else if (resumeFile && supabase) {
        if (resumeFile.size > MAX_FILE_BYTES) {
          setError('Resume file must be under 5 MB.');
          return;
        }
        const safeName = resumeFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        resumePath = `${userId}/uploads/${Date.now()}_${safeName}`;
        const { error: upErr } = await supabase.storage.from('resumes').upload(resumePath, resumeFile, {
          upsert: false,
        });
        if (upErr) {
          setError(uploadProblem(upErr.message));
          return;
        }
        uploaded.current = { file: resumeFile, path: resumePath };
      }

      requestKey.current ||= crypto.randomUUID();
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        signal: AbortSignal.timeout?.(30_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan_slug: plan.slug,
          coupon_code: couponCode.trim() || undefined,
          request_key: requestKey.current,
          intake_data: {
            full_name: fullName.trim(),
            email: userEmail,
            whatsapp_number: whatsapp.trim(),
            target_role: targetRole.trim(),
            experience_level: experienceLevel,
            preferred_locations: locations.trim(),
            resume_path: resumePath,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not initiate checkout.');
        return;
      }

      if (data.again) {
        // Already saved by an earlier press. Its own page has the payment step.
        window.location.assign(`/checkout/${plan.slug}?order=${data.order.id}`);
        return;
      }

      const session = data.checkout as CreateCheckoutSessionResult;
      if (session.redirectUrl) {
        window.location.href = session.redirectUrl;
        return;
      }

      setCreatedOrderId(data.order.id);
      // Keep the order in the address so a refresh or the back button returns to this step
      window.history.replaceState(null, '', `/checkout/${plan.slug}?order=${data.order.id}`);
      setCheckoutInfo(session);
      if (session.razorpay) await openRazorpay(session.razorpay, data.order.id);
    } catch {
      setError('We got no answer. Check your internet and press the button again. You will not get two orders, and nothing was paid.');
    } finally {
      setLoading(false);
    }
  }

  /** Opens the Razorpay window. The server decides whether the payment counts. */
  async function openRazorpay(info: RazorpayInfo, orderId: string) {
    setError('');
    setPaying(true);
    try {
      await loadRazorpay();
    } catch {
      setPaying(false);
      setError('The payment window could not load. Check your connection or turn off your ad blocker, then try again.');
      return;
    }
    const RazorpayCheckout = window.Razorpay;
    if (!RazorpayCheckout) return;
    let answered = false;
    new RazorpayCheckout({
      key: info.keyId,
      order_id: info.orderId,
      amount: info.amountPaise,
      currency: info.currency,
      name: info.name,
      description: info.description,
      prefill: info.prefill,
      theme: { color: getComputedStyle(document.querySelector('.careers') ?? document.body).getPropertyValue('--black').trim() || '#1d3b2a' },
      modal: {
        ondismiss: () => {
          if (!answered) setPaying(false);
        },
      },
      handler: async (paid: { razorpay_payment_id?: string; razorpay_signature?: string }) => {
        answered = true;
        try {
          const res = await fetch('/api/payments/razorpay/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              order_id: orderId,
              razorpay_payment_id: paid.razorpay_payment_id,
              razorpay_signature: paid.razorpay_signature,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            setPayStatus(data.status === 'paid' ? 'paid' : 'confirming');
            setCompleted(true);
          } else if (res.status >= 500 || res.status === 401) {
            // The money may have left already, so do not ask for it again
            setPayStatus('confirming');
            setCompleted(true);
          } else {
            setError(data.error || 'We could not confirm this payment. Please email us before you pay again.');
          }
        } catch {
          setPayStatus('confirming');
          setCompleted(true);
        } finally {
          setPaying(false);
        }
      },
    }).open();
  }

  async function onSubmitProof(e: FormEvent) {
    e.preventDefault();
    if (!createdOrderId) return;
    setError('');
    if (!/^\d{12}$/.test(utr.replace(/\s/g, ''))) {
      setError('Enter the 12-digit reference (UTR) from your UPI app. It is in the details of the payment.');
      return;
    }

    setProofLoading(true);
    try {
      const supabase = createClient();
      let proofPath: string | undefined;

      if (proofFile && supabase && userId) {
        if (proofFile.size > MAX_FILE_BYTES) {
          setError('Screenshot must be under 5 MB.');
          return;
        }
        const safeName = proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        proofPath = `${userId}/payment_proofs/${Date.now()}_${safeName}`;
        const { error: upErr } = await supabase.storage.from('resumes').upload(proofPath, proofFile, {
          upsert: false,
        });
        if (upErr) {
          setError(`${uploadProblem(upErr.message)} The screenshot is optional: take it out and send only the reference.`);
          return;
        }
      }

      const res = await fetch('/api/payments/submit-proof', {
        method: 'POST',
        signal: AbortSignal.timeout?.(30_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: createdOrderId,
          payment_reference: utr.trim(),
          payment_proof_path: proofPath,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Your payment details were not saved. Please press the button again. Do not pay again.');
        return;
      }
      setCompleted(true);
    } catch {
      setError('Your payment details did not reach us. Check your internet and press the button again. Your reference is still here. Do not pay again.');
    } finally {
      setProofLoading(false);
    }
  }

  if (completed) {
    return (
      <div>
        <div className="form-success" style={{ marginBottom: 28 }}>
          <h2>
            {payStatus === 'paid'
              ? 'Payment received'
              : payStatus === 'confirming'
                ? 'We are confirming your payment'
                : 'We have your payment details'}
          </h2>
          <p style={{ fontSize: 18, color: 'var(--body)', marginBottom: 24, maxWidth: '60ch' }}>
            Order <code>{createdOrderId?.slice(0, 8)}</code>{' '}
            {payStatus === 'paid'
              ? 'is confirmed. Open your dashboard to see what happens next.'
              : payStatus === 'confirming'
                ? 'will update by itself when the bank confirms, usually within a few minutes. Please do not pay again.'
                : `is waiting for a person to check your payment, within ${brand.paymentCheckHours} hours. We email you when it is confirmed, and your ${brand.remakeTurnaroundHours} hours start then. Please do not pay again.`}
          </p>
          <div className="btn-row">
            <Link className="btn btn-black" href="/dashboard?tab=orders">
              Open my dashboard
            </Link>
          </div>
        </div>

        {/* Dedicated Post-Purchase Upsell for Resume Remake buyers */}
        {plan.slug === 'resume_remake' && applicationsOpen ? (
          <div className="upsell-banner">
            <div>
              <h3>Add matched jobs for {formatInr(planMap.auto_apply_400.priceInr)}</h3>
              <p>
                Once you approve your new resume, we find open jobs that fit it and get your answers ready.
              </p>
            </div>
            <Link className="btn btn-black" href="/checkout/auto_apply_400">
              Add matched jobs
            </Link>
          </div>
        ) : null}
      </div>
    );
  }

  const upi = checkoutInfo?.upi;
  const howToPay = upi ? (
    <>
      <div className="upi-id-row">
        <span>UPI ID: {upi.upiId}</span>
        <span>{formatInr(upi.amountInr)}</span>
      </div>
      <div className="upi-pay">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={upi.qr} alt="QR code to pay with any UPI app" width={190} height={190} />
        <div>
          <p>Scan this with any UPI app. The amount is already filled in. Your app may show the account holder’s name instead of Flowmanic.</p>
          <p>Paying on this phone?</p>
          <a className="btn btn-black" href={upi.deepLink}>
            Open my UPI app
          </a>
        </div>
      </div>
    </>
  ) : null;

  return (
    <div className="checkout-grid">
      <div className="panel-box">
        <h3>{checkoutInfo ? 'Pay for your order' : full && !openingSoon ? 'Full right now' : closed ? 'Not open yet' : 'Your details'}</h3>

        {!checkoutInfo && closed ? (
          <div className="notice-box is-blue">
            {openingSoon ? (
              <>
                This plan is not open yet, so you cannot pay for it.{' '}
                {configured && paymentsOpen ? (
                  <Link href="/checkout/resume_remake" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                    See the rewrite, {formatInr(planMap.resume_remake.priceInr)}
                  </Link>
                ) : null}
              </>
            ) : soldOut && configured && paymentsOpen
              ? 'All application slots for this week are taken. New slots open as the week moves on.'
              : full && configured && paymentsOpen
                ? 'We are full right now. We take a few resumes at a time so that each one arrives when we said. Please come back in a day or two. The free check is open.'
              : 'Checkout is not open yet. Please check back soon.'}
          </div>
        ) : null}

        {!checkoutInfo && closed ? (
          <Link className="btn btn-black btn-lg" href="/resume-check">
            Check my resume free
          </Link>
        ) : null}

        {!checkoutInfo && !userId && !closed ? (
          <div className="notice-box is-blue">
            Sign in first so your order and files stay private to you.{' '}
            <Link href={`/login?next=/checkout/${plan.slug}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
              Sign in
            </Link>{' '}
            or{' '}
            <Link href={`/signup?next=/checkout/${plan.slug}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
              create account
            </Link>
            .
          </div>
        ) : null}

        {error ? <div className="notice-box is-err">{error}</div> : null}

        {!checkoutInfo && closed ? null : !checkoutInfo ? (
          <form className="form" onSubmit={onCreateOrder}>
            <div className="field">
              <label htmlFor="co-name">Full name</label>
              <input
                id="co-name"
                type="text"
                required
                placeholder="Aarav Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="co-wa">WhatsApp number</label>
              <input
                id="co-wa"
                type="tel"
                required
                placeholder="+91 98765 43210"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="co-role">Role you want</label>
              <input
                id="co-role"
                type="text"
                required
                placeholder="Accountant, Sales Manager, Backend Developer"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="co-exp">Experience</label>
              <select id="co-exp" required value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)}>
                <option value="" disabled>
                  Choose
                </option>
                {EXPERIENCE_LEVELS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>

            <div className="field full">
              <label htmlFor="co-loc">Where you want to work</label>
              <input
                id="co-loc"
                type="text"
                placeholder="Bengaluru, Pune, Hyderabad, Remote"
                value={locations}
                onChange={(e) => setLocations(e.target.value)}
              />
            </div>

            <div className="field full">
              <label htmlFor="co-file">
                Your resume <em>(optional, you can add it later in your dashboard)</em>
              </label>
              <div className="file-drop">
                <input
                  id="co-file"
                  type="file"
                  accept=".pdf,.docx"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                />
                <small style={{ color: 'var(--muted)' }}>
                  {resumeFile ? `Selected: ${resumeFile.name}` : 'PDF or Word (.docx), up to 5 MB.'}
                </small>
              </div>
            </div>

            <div className="field full">
              <label htmlFor="co-coupon">
                Coupon code <em>(optional)</em>
              </label>
              <input
                id="co-coupon"
                type="text"
                placeholder=""
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
              />
            </div>

            <div className="field full" style={{ marginTop: 6 }}>
              <button type="submit" className="btn btn-black btn-lg" disabled={loading}>
                {loading ? 'Creating order...' : `Continue to pay ${formatInr(plan.priceInr)}`}
              </button>
            </div>
          </form>
        ) : (
          <div className="upi-box">
            {resume?.noNewPayment ? (
              <div className="notice-box is-blue">
                {resume.noNewPayment === 'full' ? (
                  'We are full right now, so please do not pay today. This order stays in your dashboard, and you can pay in a day or two.'
                ) : (
                  <>
                    The offer code on this order was valid for one day, so please do not pay this one.{' '}
                    <a href={`/checkout/${plan.slug}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
                      Start a new order
                    </a>
                  </>
                )}{' '}
                Already paid? Send the reference below.
              </div>
            ) : null}
            {resume?.rejected ? (
              <div className="notice-box is-err">
                We could not find your payment{resume.rejected === 'none' ? '' : ` with the reference ${resume.rejected}`}. If you paid, do not pay again. Copy the
                12-digit reference from the payment in your UPI app and send it below.
              </div>
            ) : checkoutInfo.message && !resume?.noNewPayment ? (
              <p style={{ fontSize: 16, color: 'var(--text)' }}>{checkoutInfo.message}</p>
            ) : null}
            {checkoutInfo.redirectUrl ? (
              <a className="btn btn-black" href={checkoutInfo.redirectUrl}>
                Continue to payment
              </a>
            ) : null}

            {howToPay && resume?.rejected ? (
              <details>
                <summary style={{ cursor: 'pointer', fontWeight: 700, padding: '10px 0' }}>I have not paid yet</summary>
                {howToPay}
              </details>
            ) : (
              howToPay
            )}

            {checkoutInfo.razorpay ? (
              <div>
                <button
                  type="button"
                  className="btn btn-black btn-lg"
                  disabled={paying || !createdOrderId}
                  onClick={() => {
                    if (checkoutInfo.razorpay && createdOrderId) void openRazorpay(checkoutInfo.razorpay, createdOrderId);
                  }}
                >
                  {paying ? 'Waiting for payment...' : `Pay ${formatInr(checkoutInfo.razorpay.amountPaise / 100)}`}
                </button>
              </div>
            ) : (
            <form className="form" onSubmit={onSubmitProof} style={{ marginTop: 8 }}>
              <div className="field full">
                <label htmlFor="utr-input">12-digit reference (UTR)</label>
                <input
                  id="utr-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                  placeholder="435198201234"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="proof-file">Payment screenshot</label>
                <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--body)' }}>
                  Attach it and we can approve your order faster. Not required.
                </p>
                <div className="file-drop" style={{ background: '#fff' }}>
                  <input
                    id="proof-file"
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  />
                </div>
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-black btn-lg" disabled={proofLoading}>
                  {proofLoading ? 'Sending...' : 'Send payment details'}
                </button>
              </div>
            </form>
            )}
          </div>
        )}
      </div>

      <aside className="panel-box">
        <h3>{plan.name}</h3>
        <div className="price-amt" style={{ marginBottom: 16 }}>
          <strong>{formatInr(plan.priceInr)}</strong>
          {plan.originalPriceInr ? (
            <span className="price-strike">{formatInr(plan.originalPriceInr)}</span>
          ) : null}
        </div>
        {plan.applicationsTarget > 0 && !openingSoon ? (
          <div style={{ marginBottom: 18 }}>
            <span className="slot-bar">
              <span className="dot" aria-hidden="true" />
              {remainingSlots} / {slotCap} slots left this week
            </span>
          </div>
        ) : null}
        <ul className="features">
          {plan.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p style={{ marginTop: 22, fontSize: 13.5, color: 'var(--muted)' }}>
          By paying you agree to our{' '}
          <Link href="/terms" style={{ textDecoration: 'underline' }}>Terms</Link> and{' '}
          <Link href="/refund-policy" style={{ textDecoration: 'underline' }}>Refund Policy</Link>.
        </p>
      </aside>
    </div>
  );
}
