import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import s from '@/components/admin/customers.module.css';
import { formatInr, planMap } from '@/config/brand';
import { listCustomers, PER_PAGE, type CustomerLine, type Show } from '@/lib/admin/customers';
import { requireOwner } from '@/lib/admin/owner';
import { logError } from '@/lib/log';

export const metadata: Metadata = { title: 'Customers' };

const SHOWS: { key: Show; label: string }[] = [
  { key: 'all', label: 'Everyone' },
  { key: 'paid', label: 'Paid' },
  { key: 'never', label: 'Never ordered' },
  { key: 'contact', label: 'Said yes to contact' },
];
const dayYear = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await requireOwner();
  const params = await searchParams;
  const q = text(params.q).trim().slice(0, 80);
  const show = SHOWS.find((x) => x.key === text(params.show))?.key ?? 'all';
  const wanted = Math.min(100_000, Math.max(1, Math.floor(Number(text(params.page))) || 1));

  const found = await listCustomers(admin, { q, show, page: wanted }).catch((e: unknown) => {
    logError('admin', 'customers', e);
    return null;
  });
  const link = (page: number) => `/admin/customers?${new URLSearchParams({ ...(q && { q }), ...(show !== 'all' && { show }), page: String(page) })}`;

  return (
    <>
      <header className="adm-head">
        <div>
          <h1>Customers</h1>
          <p>Everyone who made an account, newest first. Your own account is not listed. Open a person to see their orders or write to them.</p>
        </div>
        <a className="btn btn-ghost" href="/api/admin/customers/contacts" download>
          Download contacts
        </a>
      </header>

      <div className={s.tools}>
        <Form action="/admin/customers" className="adm-find" role="search">
          <label className="sr-only" htmlFor="customer-q">
            Search by name, email or phone
          </label>
          <input id="customer-q" key={q} type="search" name="q" defaultValue={q} maxLength={80} placeholder="Name, email or phone" />
          {show !== 'all' && <input type="hidden" name="show" value={show} />}
          <button className="btn btn-black" type="submit">
            Search
          </button>
        </Form>
        {/* A plain form: next/form leaves out the value of the button that was pressed */}
        <form action="/admin/customers" className="adm-chips" aria-label="Which customers to show">
          {q && <input type="hidden" name="q" value={q} />}
          {SHOWS.map((x) => (
            <button key={x.key} type="submit" name="show" value={x.key} aria-pressed={show === x.key}>
              {x.label}
            </button>
          ))}
        </form>
      </div>

      {!found ? (
        <div className="notice-box is-err" role="alert">
          The customer list could not be read from the database. Refresh the page in a minute. If it still fails, check Connections.
        </div>
      ) : (
        <section className="adm-sheet" aria-labelledby="customers-h">
          <header>
            <h2 id="customers-h">
              {found.total.toLocaleString('en-IN')} {found.total === 1 ? 'customer' : 'customers'}
            </h2>
            {q && (
              <Link className="pt-link" href={show === 'all' ? '/admin/customers' : `/admin/customers?show=${show}`}>
                Clear the search
              </Link>
            )}
          </header>
          {found.lines.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Joined</th>
                    <th scope="col">Resume check</th>
                    <th scope="col">Orders</th>
                    <th scope="col">Paid</th>
                    <th scope="col">Open now</th>
                  </tr>
                </thead>
                <tbody>
                  {found.lines.map((c) => (
                    <Line key={c.id} c={c} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="adm-empty">
              {q
                ? `No customer matches "${q}"${show === 'all' ? '' : ' in this group'}. Try part of the name, or the email address.`
                : show === 'paid'
                  ? 'People appear here once a payment of theirs is approved.'
                  : show === 'never'
                    ? 'People who make an account but never place an order appear here.'
                    : show === 'contact'
                      ? 'People appear here when they tick the box that lets you contact them.'
                    : 'Customers appear here as soon as they make an account on the site.'}
            </p>
          )}
          {found.total > PER_PAGE && (
            <nav className={s.pages} aria-label="Pages">
              <span className="adm-quiet">
                Showing {(found.page - 1) * PER_PAGE + 1} to {Math.min(found.total, found.page * PER_PAGE)} of {found.total}
              </span>
              {found.page > 1 && (
                <Link className="btn btn-ghost" href={link(found.page - 1)}>
                  Newer
                </Link>
              )}
              {found.page * PER_PAGE < found.total && (
                <Link className="btn btn-ghost" href={link(found.page + 1)}>
                  Older
                </Link>
              )}
            </nav>
          )}
        </section>
      )}
    </>
  );
}

function Line({ c }: { c: CustomerLine }) {
  const quiet = !c.toCheck && !c.openWork.length && !c.unpaid;
  return (
    <tr>
      <td data-label="Customer">
        <Link className={s.name} href={`/admin/customers/${c.id}`}>
          {c.full_name?.trim() || c.email || 'No name given'}
        </Link>
        <small>{c.email || 'No email address'}</small>
      </td>
      <td data-label="Joined">{dayYear(c.created_at)}</td>
      <td data-label="Resume check">
        <span>{c.lead?.score === undefined ? 'None' : `${c.lead.score} of 100`}</span>
        <small>{c.lead?.contact ? 'May contact' : 'No permission to contact'}</small>
      </td>
      <td data-label="Orders">
        <span>{c.orders}</span>
        {c.trials > 0 && <small>and {c.trials} trial</small>}
      </td>
      <td data-label="Paid">{formatInr(c.paidInr)}</td>
      <td data-label="Open now">
        <div className={s.pills}>
          {c.toCheck > 0 && <span className="status-pill is-err">Payment to check</span>}
          {c.openWork.map((w) => (
            <span key={w.id} className="status-pill is-soft">
              {planMap[w.service_type]?.name ?? 'Work'} to do
            </span>
          ))}
          {c.unpaid > 0 && <span className="status-pill is-warn">Order not paid</span>}
          {quiet && <span className="adm-quiet">Nothing</span>}
        </div>
      </td>
    </tr>
  );
}
