'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useRef, useState, useTransition } from 'react';
import { formatInr } from '@/config/brand';
import { ORDER_STATUSES, type OrderPage, type OrderView, PAGE_SIZE, spaced, STATUS_TEXT } from '@/lib/admin/orders';
import type { OrderStatus } from '@/lib/supabase/types';
import { shortId } from './ui';
import css from './orders.module.css';

type Step = 'approve' | 'enter' | 'work' | 'reject' | 'refund';
interface Ask {
  step: Step;
  order: OrderView;
}
interface Props {
  /** null when the database could not be read */
  waiting: { list: OrderView[]; total: number } | null;
  orders: OrderPage | null;
  q: string;
  status: OrderStatus | null;
}

/** Sends one action to the server. Returns the reply, or the words to show when it failed. */
async function send(path: string, body: object): Promise<{ data?: Record<string, unknown>; error?: string }> {
  try {
    const res = await fetch(`/api/admin/orders/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { data } : { error: data.error || 'That did not work. Please try again.' };
  } catch {
    return { error: 'The server could not be reached. Check your internet and try again.' };
  }
}

const href = (q: string, status: OrderStatus | null, page = 1) => {
  const p = new URLSearchParams();
  if (status) p.set('status', status);
  if (q) p.set('q', q);
  if (page > 1) p.set('page', String(page));
  return `/admin/orders${p.size ? `?${p}` : ''}`;
};

export default function OrdersBoard({ waiting, orders, q, status }: Props) {
  const router = useRouter();
  const [loading, start] = useTransition();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState<{ text: ReactNode; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const go = (to: string) => start(() => router.push(to, { scroll: false }));

  // Shows the screenshot itself next to "Approve payment", not just a link, so a glance is enough to check it.
  // The link stays good for 2 minutes; long enough to look at the picture here.
  const waitingKey = (waiting?.list ?? [])
    .filter((o) => o.hasProof)
    .map((o) => o.id)
    .join(',');
  useEffect(() => {
    let stopped = false;
    for (const id of waitingKey ? waitingKey.split(',') : []) {
      send('proof', { order_id: id }).then(({ data }) => {
        if (!stopped && data?.url) setProofUrls((m) => ({ ...m, [id]: String(data.url) }));
      });
    }
    return () => {
      stopped = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingKey]);

  async function viewProof(id: string) {
    setNote(null);
    // Opened before the request, because browsers block windows that open later
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    const { data, error } = await send('proof', { order_id: id });
    if (error || !data) {
      tab?.close();
      setNote({ text: error, bad: true });
    } else if (tab) tab.location.replace(String(data.url));
    else setNote({ text: 'Your browser blocked the new tab. Allow pop-ups for this site, then press "View proof" again.', bad: true });
  }

  async function download() {
    setSaving(true);
    setNote(null);
    try {
      const res = await fetch('/api/admin/orders/export');
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'flowmanic-orders.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNote({ text: 'The spreadsheet with all orders was downloaded.' });
    } catch (e) {
      setNote({ text: `The spreadsheet was not made. ${(e instanceof Error && e.message) || 'Please try again.'}`, bad: true });
    } finally {
      setSaving(false);
    }
  }

  function done({ step, order }: Ask, emailed?: boolean) {
    setAsk(null);
    setNote({
      text:
        step === 'reject' ? (
          `The payment from ${order.name} was rejected. ${emailed ? 'They got an email that asks for the right reference.' : 'No email went out, so write to them yourself.'}`
        ) : step === 'refund' ? (
          `The order from ${order.name} is marked as refunded, and its work has stopped. ${emailed === undefined ? '' : emailed ? 'They got an email.' : 'No email went out, so write to them yourself.'}`
        ) : (
          <>
            {step === 'work'
              ? `The work for ${order.name} was created.`
              : emailed === false
                ? `The payment from ${order.name} is approved, but no email went out. Write to them yourself.`
                : `The payment from ${order.name} is approved.`} <Link href="/admin/rewrites">Go to the work</Link>
          </>
        ),
    });
    start(() => router.refresh());
  }

  const counts = orders?.counts;
  const everything = counts ? ORDER_STATUSES.reduce((n, s) => n + counts[s], 0) : 0;

  return (
    <>
      <header className="adm-head">
        <div>
          <h1>Orders</h1>
          <p>Check new payments against your bank or UPI app, then approve them.</p>
        </div>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={download}>
          {saving ? 'Making the file...' : 'Download all orders'}
        </button>
      </header>

      <div role="status" className={css.live}>
        {note ? <div className={`notice-box${note.bad ? ' is-err' : ''}`}>{note.text}</div> : null}
      </div>

      <section className="adm-sheet" aria-labelledby="waiting-h">
        <header>
          <h2 id="waiting-h">Payments to check</h2>
          {waiting && waiting.total > 1 ? <span className="adm-quiet">{waiting.total > waiting.list.length ? `Showing the oldest ${waiting.list.length} of ${waiting.total}` : 'Oldest first'}</span> : null}
        </header>
        {!waiting ? (
          <div className="notice-box is-err">The waiting payments could not be read, so some may be missing here. Refresh the page in a minute.</div>
        ) : waiting.list.length ? (
          <ul className={css.queue}>
            {waiting.list.map((o) => (
              <Waiting key={o.id} order={o} proofUrl={proofUrls[o.id]} onAsk={(step) => setAsk({ step, order: o })} onProof={() => viewProof(o.id)} />
            ))}
          </ul>
        ) : (
          <p className="adm-empty">No payment is waiting. When a customer pays by UPI and sends the reference number, it shows up here.</p>
        )}
      </section>

      <section className="adm-sheet" aria-labelledby="all-h" aria-busy={loading}>
        <header>
          <h2 id="all-h">All orders</h2>
        </header>
        <Find key={q} q={q} onFind={(text) => go(href(text, status))} />
        {counts ? (
          <div className={`adm-chips ${css.chips}`} role="group" aria-label="Show orders by status">
            <button type="button" aria-pressed={!status} onClick={() => go(href(q, null))}>
              All ({everything})
            </button>
            {ORDER_STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => go(href(q, s))}>
                {STATUS_TEXT[s].text} ({counts[s]})
              </button>
            ))}
          </div>
        ) : null}
        {orders?.tooMany ? <p className="adm-quiet">Many customers fit these words, so some orders may be missing. Type more of the name or email.</p> : null}
        {!orders ? (
          <div className="notice-box is-err">The orders could not be read. Refresh the page in a minute.</div>
        ) : orders.list.length ? (
          <>
            <OrderTable list={orders.list} onAsk={setAsk} onProof={viewProof} />
            {orders.pages > 1 ? (
              <nav className={css.pages} aria-label="Pages of orders">
                <button type="button" className="pt-btn-sm" disabled={orders.page <= 1 || loading} onClick={() => go(href(q, status, orders.page - 1))}>
                  Newer orders
                </button>
                <span>
                  {(orders.page - 1) * PAGE_SIZE + 1} to {(orders.page - 1) * PAGE_SIZE + orders.list.length} of {orders.total}
                </span>
                <button type="button" className="pt-btn-sm" disabled={orders.page >= orders.pages || loading} onClick={() => go(href(q, status, orders.page + 1))}>
                  Older orders
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          <p className="adm-empty">
            {q
              ? `No order fits "${q}"${status ? ` with the status "${STATUS_TEXT[status].text}"` : ''}. Try part of the name, the email or the reference number.`
              : status
                ? `No order has the status "${STATUS_TEXT[status].text}" right now.`
                : 'There are no orders yet. Each order shows up here as soon as a customer starts to pay.'}
          </p>
        )}
      </section>

      {ask ? <Confirm key={ask.order.id + ask.step} {...ask} onClose={() => setAsk(null)} onDone={(emailed) => done(ask, emailed)} /> : null}
    </>
  );
}

function Find({ q, onFind }: { q: string; onFind: (text: string) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onFind(String(new FormData(e.currentTarget).get('q') ?? '').trim());
  };
  return (
    <form role="search" onSubmit={submit}>
      <label className={css.label} htmlFor="order-q">
        Find by name, email, UPI reference or order number
      </label>
      <div className="adm-find">
        <input id="order-q" name="q" type="search" defaultValue={q} autoComplete="off" />
        <button type="submit" className="btn btn-black">
          Find orders
        </button>
        {q ? (
          <button type="button" className="pt-link" onClick={() => onFind('')}>
            Clear search
          </button>
        ) : null}
      </div>
    </form>
  );
}

function Waiting({ order: o, proofUrl, onAsk, onProof }: { order: OrderView; proofUrl?: string; onAsk: (s: Step) => void; onProof: () => void }) {
  return (
    <li className={css.pay}>
      <div className={css.who}>
        <h3>{o.name}</h3>
        <span>{o.email}</span>
        <span>
          {o.plan}
          {o.coupon ? `, offer code ${o.coupon}` : ''}
        </span>
        <span>
          Ordered {o.waited} ({o.placed})
        </span>
        {o.trial ? <span className="status-pill is-soft">Test, not counted</span> : null}
      </div>
      <dl className={css.match}>
        <div>
          <dt>Amount</dt>
          <dd>{formatInr(o.amount)}</dd>
        </div>
        <div>
          <dt>UPI reference</dt>
          <dd>{o.reference ? <Reference value={o.reference} /> : 'None given'}</dd>
        </div>
      </dl>
      <Repeated order={o} />
      {o.hasProof ? (
        <button type="button" className={css.proof} onClick={onProof} title="Open the full screenshot or file">
          {proofUrl && !/\.pdf(\?|$)/i.test(proofUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={proofUrl} alt={`Payment screenshot from ${o.name}`} onError={(e) => (e.currentTarget.style.display = 'none')} />
          ) : proofUrl ? (
            <span className="adm-quiet">PDF file</span>
          ) : (
            <span className="sr-only">Loading the screenshot</span>
          )}
        </button>
      ) : (
        <span className="adm-quiet">No screenshot sent</span>
      )}
      <div className="adm-acts">
        <button type="button" className="btn btn-black" onClick={() => onAsk('approve')}>
          Approve payment
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onAsk('reject')}>
          Reject
        </button>
        {o.hasProof ? (
          <button type="button" className="pt-link" onClick={onProof}>
            View full screenshot
          </button>
        ) : null}
        <button type="button" className="pt-link" onClick={() => onAsk('refund')}>
          I sent the money back
        </button>
      </div>
    </li>
  );
}

function Reference({ value }: { value: string }) {
  const [said, setSaid] = useState('');
  const text = useRef<HTMLSpanElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setSaid('Copied');
    } catch {
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
      setSaid('Selected, now copy it');
    }
    setTimeout(() => setSaid(''), 2500);
  }
  const groups = spaced(value).split(' ');
  return (
    <span className={css.ref}>
      {/* The gaps are drawn, not typed, so selecting the number copies the digits alone */}
      <span ref={text} className={css.digits}>
        {groups.map((g, i) => (
          <span key={i}>{g}</span>
        ))}
      </span>
      <button type="button" className="pt-btn-sm" onClick={copy}>
        Copy
        <span className="sr-only"> UPI reference</span>
      </button>
      <span role="status" className={css.said}>
        {said}
      </span>
    </span>
  );
}

function Repeated({ order: o }: { order: OrderView }) {
  if (!o.sameReference.length) return null;
  return (
    <div className={`notice-box is-err ${css.repeat}`}>
      This UPI reference is also on{' '}
      {o.sameReference.map((x, i) => (
        <span key={x.id}>
          {i ? ', ' : ''}
          the order from {x.name} ({shortId(x.id)}, {STATUS_TEXT[x.status].text.toLowerCase()})
        </span>
      ))}
      . One bank payment pays for one order, so check that you received two.
    </div>
  );
}

function OrderTable({ list, onAsk, onProof }: { list: OrderView[]; onAsk: (a: Ask) => void; onProof: (id: string) => void }) {
  return (
    <div className="table-wrap">
      <table className={`table ${css.table}`}>
        <thead>
          <tr>
            <th scope="col">Customer</th>
            <th scope="col">Plan</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">Reference</th>
            <th scope="col">Next step</th>
          </tr>
        </thead>
        <tbody>
          {list.map((o) => (
            <tr key={o.id}>
              <td data-label="Customer">
                <strong>{o.name}</strong>
                <small>{o.email}</small>
              </td>
              <td data-label="Plan">
                {o.plan}
                <small>{o.placed}</small>
              </td>
              <td data-label="Amount">
                {formatInr(o.amount)}
                {o.coupon ? <small className={css.keep}>{o.coupon}</small> : null}
              </td>
              <td data-label="Status">
                <span className={`status-pill ${STATUS_TEXT[o.status].tone}`}>{STATUS_TEXT[o.status].text}</span>
                {o.paid && o.status === 'paid' ? <small>on {o.paid}</small> : null}
                {o.trial ? <small>Test, not counted</small> : null}
              </td>
              <td data-label="Reference">
                <span className={css.keep}>{o.razorpay ? 'Razorpay' : o.reference ? spaced(o.reference) : 'None yet'}</span>
                <small className={css.keep}>Order {shortId(o.id)}</small>
              </td>
              <td data-label="Next step">
                <div className={css.next}>
                  <Next order={o} onAsk={(step) => onAsk({ step, order: o })} onProof={() => onProof(o.id)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Next({ order: o, onAsk, onProof }: { order: OrderView; onAsk: (s: Step) => void; onProof: () => void }) {
  const button = (step: Step, text: string) => (
    <button type="button" className="pt-link" onClick={() => onAsk(step)}>
      {text}
      <span className="sr-only">, {o.name}</span>
    </button>
  );
  return (
    <>
      {o.status === 'pending_verification' || (o.status === 'failed' && o.reference && !o.razorpay) ? button('approve', 'Approve payment') : null}
      {o.noWork ? button('work', 'Create the work') : null}
      {o.status === 'paid' && o.workId ? (
        <Link className="pt-link" href={`/admin/rewrites?id=${o.workId}`}>
          Open the work<span className="sr-only"> for {o.name}</span>
        </Link>
      ) : null}
      {o.hasProof ? (
        <button type="button" className="pt-link" onClick={onProof}>
          View proof<span className="sr-only">, {o.name}</span>
        </button>
      ) : null}
      {o.status === 'paid' ? button('refund', 'Mark refunded') : null}
      {o.status === 'created' && !o.razorpay ? button('enter', 'Enter their payment') : null}
      {o.status === 'created' ? <span className="adm-quiet">Waiting for the customer to pay</span> : null}
    </>
  );
}

/** One question before anything that emails a customer, starts work or stops it. */
function Confirm({ step, order: o, onClose, onDone }: Ask & { onClose: () => void; onDone: (emailed?: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
  }, []);

  const money = formatInr(o.amount);
  const words: Record<Step, { title: string; text: ReactNode; yes: string }> = {
    approve: {
      title: `${money} from ${o.name}, reference ${o.reference ? spaced(o.reference) : 'not given'}: is it in your account?`,
      text: 'Look in your bank or UPI app, not only at the screenshot. When you approve, the customer gets an email and the work starts.',
      yes: 'Yes, approve payment',
    },
    enter: {
      title: `Enter the payment of ${money} from ${o.name}`,
      text: 'For a customer who paid but never sent the reference. Find the payment in your bank or UPI app first and copy its 12-digit reference (UTR). The payment is approved, the customer gets an email and the work starts.',
      yes: 'Approve this payment',
    },
    work: { title: `Create the work for ${o.name}?`, text: `This order is paid, but no work was made for it. This adds "${o.plan}" to your list. The customer gets no new email.`, yes: 'Create the work' },
    reject: {
      title: `Reject the payment of ${money} from ${o.name}?`,
      text: 'Do this only if the money is not in your account. The customer gets an email that asks them to check the reference. If the money arrives later, you can still approve this order under "All orders".',
      yes: 'Reject payment',
    },
    refund: {
      title: `Have you sent ${money} back to ${o.name}?`,
      text: `Send the money back first${o.razorpay ? ', in Razorpay' : ', from your bank or UPI app'}. This button marks the order as refunded, stops its work and emails the customer. It does not move any money, and you cannot undo it here.`,
      yes: 'Yes, mark refunded',
    },
  };
  const w = words[step];

  async function yes() {
    setBusy(true);
    setError('');
    const res = await (step === 'approve' || step === 'work' ? send('approve', { order_id: o.id }) : step === 'enter' ? send('approve', { order_id: o.id, reference }) : send('close', { order_id: o.id, action: step }));
    if (res.error) {
      setError(res.error);
      setBusy(false);
      return;
    }
    // Closing it first gives the focus back to the page
    box.current?.close();
    onDone(res.data?.emailed as boolean | undefined);
  }

  return (
    <dialog
      ref={box}
      className={css.dialog}
      aria-labelledby="ask-h"
      aria-describedby="ask-p"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) {
          box.current?.close();
          onClose();
        }
      }}
    >
      <h2 id="ask-h">{w.title}</h2>
      {step === 'approve' ? <Repeated order={o} /> : null}
      <p id="ask-p">{w.text}</p>
      {step === 'enter' ? (
        <div className="field">
          <label htmlFor="ask-utr">12-digit reference (UTR)</label>
          <input id="ask-utr" type="text" inputMode="numeric" autoComplete="off" value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      ) : null}
      <div aria-live="assertive">{error ? <div className="notice-box is-err">{error}</div> : null}</div>
      <div className="adm-acts">
        <button type="button" className="btn btn-black" disabled={busy} onClick={yes}>
          {busy ? 'Saving...' : w.yes}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          autoFocus
          onClick={() => {
            box.current?.close();
            onClose();
          }}
        >
          Cancel
        </button>
      </div>
    </dialog>
  );
}
