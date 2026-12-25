'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatInr } from '@/config/brand';
import { COUPON_LIMITS, priceWith, readCoupon, underHalf } from '@/lib/admin/coupons';
import s from './offers.module.css';

const EMPTY = { code: '', kind: 'rupees' as 'rupees' | 'percent', amount: '', ends: '', max_uses: '', min_order: '' };

export default function OfferForm({ plans, today }: { plans: { name: string; price: number }[]; today: string }) {
  const router = useRouter();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((old) => ({ ...old, [key]: e.target.value }));

  // The price depends on the amount and the smallest order only, so show it before the code has a name
  const draft = readCoupon({ ...f, code: 'PREVIEW', ends: '', max_uses: '' });
  const prices = f.amount && 'coupon' in draft ? plans.map((p) => ({ ...p, after: priceWith(p.price, draft.coupon) })) : [];
  const cheap = prices.some((p) => p.after != null && underHalf(p.price, p.after));

  async function create(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const read = readCoupon(f);
    if ('error' in read) return setResult({ good: false, text: read.error });
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/admin/coupons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        setResult({ good: true, text: `${out.code} is on. Customers can use it now.` });
        setF(EMPTY);
        router.refresh();
      } else setResult({ good: false, text: out.error || 'The code was not created. Please try again.' });
    } catch {
      setResult({ good: false, text: 'We could not reach the site. Refresh the page to see if the code was created.' });
    }
    setBusy(false);
  }

  return (
    <form className={s.form} onSubmit={create} noValidate>
      <div className="field">
        <label htmlFor="offer-code">Code</label>
        <input id="offer-code" className={s.code} value={f.code} onChange={(e) => set('code')({ target: { value: e.target.value.toUpperCase() } })} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="offer-code-h" />
        <small id="offer-code-h" className="adm-quiet">
          3 to 20 letters and numbers
        </small>
      </div>

      <fieldset className={s.kinds}>
        <legend>Discount in</legend>
        {(['rupees', 'percent'] as const).map((k) => (
          <label key={k}>
            <input type="radio" name="kind" value={k} checked={f.kind === k} onChange={set('kind')} />
            {k === 'rupees' ? 'Rupees' : 'Percent'}
          </label>
        ))}
      </fieldset>

      <div className="field">
        <label htmlFor="offer-amount">{f.kind === 'rupees' ? 'Rupees off' : 'Percent off'}</label>
        <input id="offer-amount" inputMode="numeric" value={f.amount} onChange={set('amount')} maxLength={4} autoComplete="off" aria-describedby="offer-amount-h" />
        <small id="offer-amount-h" className="adm-quiet">
          From 1 to {COUPON_LIMITS[f.kind]}
        </small>
      </div>

      <div aria-live="polite" className={s.prices}>
        {prices.map((p) => (
          <p key={p.name}>
            {p.after == null ? (
              `The code does not work for ${p.name}, which costs ${formatInr(p.price)}.`
            ) : (
              <>
                {p.name}: the customer pays <strong>{formatInr(p.after)}</strong> instead of {formatInr(p.price)}.
              </>
            )}
          </p>
        ))}
        {cheap && <p className="notice-box is-err">This is less than half the normal price. Check that you want this.</p>}
      </div>

      <div className="field">
        <label htmlFor="offer-ends">
          Last day <em>(optional)</em>
        </label>
        <input id="offer-ends" type="date" min={today} value={f.ends} onChange={set('ends')} aria-describedby="offer-ends-h" />
        <small id="offer-ends-h" className="adm-quiet">
          Works until midnight at the end of that day, India time
        </small>
      </div>
      <div className="field">
        <label htmlFor="offer-uses">
          Number of uses <em>(optional)</em>
        </label>
        <input id="offer-uses" inputMode="numeric" value={f.max_uses} onChange={set('max_uses')} maxLength={5} autoComplete="off" aria-describedby="offer-uses-h" />
        <small id="offer-uses-h" className="adm-quiet">
          Leave empty for no limit
        </small>
      </div>
      <div className="field">
        <label htmlFor="offer-min">
          Smallest order in rupees <em>(optional)</em>
        </label>
        <input id="offer-min" inputMode="numeric" value={f.min_order} onChange={set('min_order')} maxLength={5} autoComplete="off" aria-describedby="offer-min-h" />
        <small id="offer-min-h" className="adm-quiet">
          The code works only on plans that cost this much or more
        </small>
      </div>

      <button type="submit" className="btn btn-black" disabled={busy}>
        {busy ? 'Creating' : 'Create code'}
      </button>
      <div aria-live="polite">{result && <p className={`notice-box${result.good ? '' : ' is-err'}`}>{result.text}</p>}</div>
    </form>
  );
}
