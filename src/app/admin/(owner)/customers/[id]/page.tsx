import type { Metadata } from 'next';
import Link from 'next/link';
import CustomerEmail from '@/components/admin/CustomerEmail';
import CustomerResume from '@/components/admin/CustomerResume';
import s from '@/components/admin/customers.module.css';
import { dayTime, shortId } from '@/components/admin/ui';
import { brand, formatInr, planMap, whatsappUrl } from '@/config/brand';
import { findResume, isId } from '@/lib/admin/customers';
import { requireOwner } from '@/lib/admin/owner';
import { incomeInr, isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, OrderRow } from '@/lib/supabase/types';

export const metadata: Metadata = { title: 'Customer' };

const LATEST = 100;
const dayYear = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const ORDER_STATE: Record<OrderRow['status'], [string, string]> = {
  created: ['Not paid', 'is-warn'],
  pending_verification: ['Payment to check', 'is-err'],
  paid: ['Paid', 'is-blue'],
  failed: ['Payment not received', 'is-warn'],
  refunded: ['Refunded', 'is-warn'],
};
const WORK_STATE: Record<FulfillmentRow['status'], [string, string]> = {
  submitted: ['Not started', 'is-soft'],
  in_review: ['In review', 'is-soft'],
  in_progress: ['Started', 'is-soft'],
  completed: ['Done', 'is-blue'],
};
type Order = Pick<OrderRow, 'id' | 'plan_slug' | 'amount_inr' | 'coupon_code' | 'payment_provider' | 'status' | 'created_at'>;
type Work = Pick<FulfillmentRow, 'id' | 'service_type' | 'status' | 'created_at'>;

const Back = () => (
  <Link className="pt-link" href="/admin/customers">
    All customers
  </Link>
);

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { admin } = await requireOwner();
  const { id } = await params;
  if (!isId(id)) return <Missing />;

  const newest = { ascending: false } as const;
  const [person, orderRead, workRead, resume] = await Promise.all([
    admin.from('profiles').select('id, full_name, email, whatsapp_number, created_at').eq('id', id).maybeSingle(),
    admin
      .from('orders')
      .select('id, plan_slug, amount_inr, coupon_code, payment_provider, status, created_at', { count: 'exact' })
      .eq('user_id', id)
      .order('created_at', newest)
      .limit(LATEST),
    admin
      .from('service_fulfillments')
      .select('id, service_type, status, created_at', { count: 'exact' })
      .eq('user_id', id)
      .order('created_at', newest)
      .limit(LATEST),
    findResume(admin, id).catch(() => undefined),
  ]);

  if (person.error) {
    return (
      <>
        <Back />
        <div className="notice-box is-err" role="alert">
          This customer could not be read from the database. Refresh the page in a minute. If it still fails, check Connections.
        </div>
      </>
    );
  }
  const p = person.data;
  if (!p) return <Missing />;

  const orders = (orderRead.data ?? []) as Order[];
  const work = (workRead.data ?? []) as Work[];
  const name = p.full_name?.trim() || '';
  const digits = (p.whatsapp_number || '').replace(/\D/g, '').replace(/^0+/, '');
  const first = name.split(/\s+/)[0];

  return (
    <>
      <header className="adm-head">
        <div className={s.who}>
          <Back />
          <h1>{name || p.email || 'No name given'}</h1>
          <p>
            Joined {dayYear(p.created_at)}.
            {!orderRead.error && ` ${(orderRead.count ?? 0) > LATEST ? `Paid in their latest ${LATEST} orders` : 'Paid so far'}: ${formatInr(incomeInr(orders))}.`}
          </p>
        </div>
      </header>

      <div className="adm-cols adm-cols--two">
        <div className={s.stack}>
          <section className="adm-sheet" aria-labelledby="contact-h">
            <header>
              <h2 id="contact-h">Contact</h2>
            </header>
            <dl className={s.facts}>
              <div>
                <dt>Email</dt>
                <dd>{p.email || 'None given'}</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>
                  {p.whatsapp_number || 'None given'}
                  {digits.length >= 10 && (
                    <a
                      className="pt-link"
                      href={whatsappUrl(`Hello${first ? ` ${first}` : ''}, this is ${brand.name}.`, digits)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open WhatsApp chat
                    </a>
                  )}
                </dd>
              </div>
              <div>
                <dt>Resume</dt>
                <dd>
                  {resume === undefined ? (
                    <div className="notice-box is-err">The resume could not be looked up. Refresh the page in a minute.</div>
                  ) : resume ? (
                    <CustomerResume id={p.id} />
                  ) : (
                    'Not uploaded yet'
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="adm-sheet" aria-labelledby="orders-h">
            <header>
              <h2 id="orders-h">Orders</h2>
              {(orderRead.count ?? 0) > LATEST && <span className="adm-quiet">Showing the latest {LATEST}</span>}
            </header>
            {orderRead.error ? (
              <div className="notice-box is-err">The orders could not be read. Refresh the page in a minute.</div>
            ) : orders.length ? (
              <ul className="adm-list">
                {orders.map((o) => (
                  <li key={o.id}>
                    <div>
                      <strong>
                        {planMap[o.plan_slug]?.name ?? 'Order'}, {formatInr(o.amount_inr)}
                      </strong>
                      <small>
                        {dayTime(o.created_at)}. Order {shortId(o.id)}.{o.coupon_code && ` Code ${o.coupon_code}.`}
                        {isTrialOrder(o) && ' Trial order, not counted as money.'}
                      </small>
                    </div>
                    <div className="adm-acts">
                      <span className={`status-pill ${ORDER_STATE[o.status][1]}`}>{ORDER_STATE[o.status][0]}</span>
                      {o.status === 'pending_verification' && (
                        <Link className="pt-link" href="/admin/orders">
                          Go to orders
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-empty">This person has not ordered anything. An order shows here as soon as they start to pay.</p>
            )}
          </section>

          <section className="adm-sheet" aria-labelledby="work-h">
            <header>
              <h2 id="work-h">Work for this customer</h2>
              {(workRead.count ?? 0) > LATEST && <span className="adm-quiet">Showing the latest {LATEST}</span>}
            </header>
            {workRead.error ? (
              <div className="notice-box is-err">The work could not be read. Refresh the page in a minute.</div>
            ) : work.length ? (
              <ul className="adm-list">
                {work.map((w) => (
                  <li key={w.id}>
                    <div>
                      <strong>{planMap[w.service_type]?.name ?? 'Work'}</strong>
                      <small>Since {dayTime(w.created_at)}</small>
                    </div>
                    <div className="adm-acts">
                      <span className={`status-pill ${WORK_STATE[w.status][1]}`}>{WORK_STATE[w.status][0]}</span>
                      <Link className="pt-link" href={`/admin/rewrites?id=${w.id}`}>
                        Open the work
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-empty">Work shows here once a payment from this person is approved.</p>
            )}
          </section>
        </div>

        <section className="adm-sheet" aria-labelledby="write-h">
          <header>
            <h2 id="write-h">Write an email</h2>
          </header>
          {p.email ? (
            <CustomerEmail id={p.id} to={p.email} replyTo={brand.supportEmail} signoff={brand.name} canSend={Boolean(process.env.RESEND_API_KEY)} />
          ) : (
            <p className="adm-empty">This customer has no email address, so you cannot write to them here.</p>
          )}
        </section>
      </div>
    </>
  );
}

function Missing() {
  return (
    <section className="adm-sheet">
      <h1 className={s.missing}>This customer was not found</h1>
      <p className="adm-empty">The link may be old, or the account may be gone. Look for the person in the list.</p>
      <Back />
    </section>
  );
}
