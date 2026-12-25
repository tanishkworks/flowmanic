import Link from 'next/link';
import type { ReactNode } from 'react';
import { brand, formatInr } from '@/config/brand';
import { ordersOpen } from '@/config/siteMode';
import { CHART_DAYS, headline, nextToDo, type Today } from '@/lib/admin/today';
import { ago, dayTime } from './ui';
import css from './today.module.css';

const Failed = ({ what }: { what: string }) => <div className="notice-box is-err">{what} could not be read. Refresh the page in a minute.</div>;

export default function TodayBoard({ payments, rewrites, income, signUps, activity, admins, now }: Today) {
  const tasks = nextToDo([...(payments?.tasks ?? []), ...(rewrites?.tasks ?? [])]);
  const waiting = (payments?.count ?? 0) + (rewrites?.count ?? 0);
  const late = rewrites?.late ?? 0;
  const allRead = payments && rewrites;

  return (
    <>
      <header className="adm-head">
        <div>
          <h1>{headline(payments?.count ?? null, rewrites?.count ?? null)}</h1>
          <p>
            {late
              ? `${late === 1 ? '1 rewrite is' : `${late} rewrites are`} past the ${brand.remakeTurnaroundHours} hours you promised. Start there.`
              : waiting
                ? 'The list below shows what to do first.'
                : allRead
                  ? 'New payments and rewrites show up here as soon as they come in.'
                  : 'Refresh the page in a minute. If it stays like this, open Connections.'}
          </p>
        </div>
      </header>

      {admins && admins > 1 ? (
        <div className="notice-box is-err">
          {admins} accounts have admin rights in the database, and there should be one. The others cannot open this dashboard, but they could still read customer data. Ask Claude to remove them.
        </div>
      ) : null}

      <div className="adm-nums">
        <Num href="/admin/orders" value={payments?.count} look={Boolean(payments?.count)}>
          {payments?.count === 1 ? 'payment to check' : 'payments to check'}
        </Num>
        <Num href="/admin/rewrites" value={rewrites?.count} look={Boolean(rewrites?.count)}>
          {rewrites?.count === 1 ? 'rewrite to deliver' : 'rewrites to deliver'}
          {late ? `, ${late} late` : ''}
        </Num>
        <Num href="/admin/orders?status=paid" value={income && formatInr(income.month)}>
          income in the last 30 days
        </Num>
        <Num href="/admin/customers" value={signUps}>
          {signUps === 1 ? 'new sign-up' : 'new sign-ups'} in the last 7 days
        </Num>
      </div>

      <div className="adm-cols adm-cols--two">
        <section className="adm-sheet" aria-labelledby="next-h">
          <header>
            <h2 id="next-h">Next to do</h2>
            {waiting > tasks.length ? (
              <span className="adm-quiet">
                The first {tasks.length} of {waiting}
              </span>
            ) : null}
          </header>
          {!payments ? <Failed what="Payments" /> : null}
          {!rewrites ? <Failed what="Rewrites" /> : null}
          {tasks.length ? (
            <ol className={`adm-list ${css.list}`}>
              {tasks.map((t) => (
                <li key={t.id}>
                  <Link href={t.href}>
                    <span>
                      <strong>{t.title}</strong>
                      <small>{t.detail}</small>
                    </span>
                    {t.late ? <span className="status-pill is-err">Late</span> : null}
                  </Link>
                </li>
              ))}
            </ol>
          ) : allRead ? (
            <p className="adm-empty">Nothing is waiting. A new payment shows up here first, and the rewrite follows after you approve it.</p>
          ) : null}
        </section>

        <section className="adm-sheet" aria-labelledby="income-h">
          <Income income={income} />
        </section>

        <section className="adm-sheet" aria-labelledby="recent-h">
          <header>
            <h2 id="recent-h">Latest activity</h2>
          </header>
          {!activity ? (
            <Failed what="The latest activity" />
          ) : activity.length ? (
            <ul className={`adm-list ${css.list}`}>
              {activity.map((a) => {
                const line = (
                  <>
                    <span>
                      <strong>{a.text}</strong>
                      {a.detail ? <small>{a.detail}</small> : null}
                    </span>
                    <time dateTime={a.at} title={dayTime(a.at)}>
                      {ago(a.at, now)}
                    </time>
                  </>
                );
                return <li key={a.key}>{a.href ? <Link href={a.href}>{line}</Link> : <div>{line}</div>}</li>;
              })}
            </ul>
          ) : (
            <p className="adm-empty">Nothing has happened yet. Sign-ups, orders, payments and deliveries show up here, newest first.</p>
          )}
        </section>

        <section className="adm-sheet" aria-labelledby="shop-h">
          <header>
            <h2 id="shop-h">Your shop</h2>
            <span className={`status-pill ${ordersOpen ? 'is-blue' : 'is-warn'}`}>{ordersOpen ? 'Open' : 'Not open yet'}</span>
          </header>
          <p>
            {ordersOpen
              ? 'Customers can order now.'
              : 'Customers cannot order now. The site tells them that orders open soon. The free resume check works for everyone.'}
          </p>
          <p className={`adm-quiet ${css.how}`}>This is set in the code of the site, so there is no button for it here. Ask Claude to change it.</p>
        </section>
      </div>
    </>
  );
}

function Num({ href, value, look, children }: { href: string; value: ReactNode; look?: boolean; children: ReactNode }) {
  return (
    <Link className={`adm-num ${css.num}`} href={href} data-look={look || undefined}>
      <strong className={value == null ? css.unread : undefined}>{value ?? 'Not read'}</strong>
      <small>{children}</small>
    </Link>
  );
}

const dayName = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** A list with bars. Every amount is written out, so it reads the same with or without the bars. */
function Income({ income }: Pick<Today, 'income'>) {
  const top = Math.max(0, ...(income?.days.map((d) => d.inr) ?? []));
  const sum = income?.days.reduce((n, d) => n + d.inr, 0) ?? 0;
  return (
    <>
      <header>
        <h2 id="income-h">Income, last {CHART_DAYS} days</h2>
        {top ? <strong className={css.sum}>{formatInr(sum)}</strong> : null}
      </header>
      {!income ? (
        <Failed what="Income" />
      ) : top ? (
        <>
          <ol className={css.bars}>
            {income.days.map((d, i) => (
              <li key={d.start} data-none={d.inr ? undefined : true}>
                <span>{i ? dayName(d.start) : 'Today'}</span>
                <i aria-hidden="true">
                  <b style={{ width: `${(d.inr / top) * 100}%` }} />
                </i>
                <span>{formatInr(d.inr)}</span>
              </li>
            ))}
          </ol>
          <p className={`adm-quiet ${css.how}`}>Days are in India time. Test orders and refunded orders are not counted.</p>
        </>
      ) : (
        <p className="adm-empty">No income in the last {CHART_DAYS} days. A payment shows up here on the day you approve it.</p>
      )}
    </>
  );
}
