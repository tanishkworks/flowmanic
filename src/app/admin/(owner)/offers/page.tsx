import type { Metadata } from 'next';
import OfferForm from '@/components/admin/OfferForm';
import OfferSwitch from '@/components/admin/OfferSwitch';
import s from '@/components/admin/offers.module.css';
import { formatInr, isPlanOpen, LAUNCH, mainPlan, plans } from '@/config/brand';
import { couponState, priceWith, underHalf, type CouponRow, type CouponState } from '@/lib/admin/coupons';
import { ordersOpen } from '@/config/siteMode';
import { requireOwner } from '@/lib/admin/owner';
import { launchPrice } from '@/lib/payments/launch';
import type { PlanRow } from '@/lib/supabase/types';

export const metadata: Metadata = { title: 'Offers' };

const LATEST = 200;
const dayYear = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const STATE: Record<CouponState, [string, string]> = {
  on: ['On', 'is-blue'],
  off: ['Off', 'is-soft'],
  expired: ['Expired', 'is-warn'],
  'used up': ['Used up', 'is-warn'],
};

const worth = (c: CouponRow) => {
  const parts = [c.discount_inr > 0 && `${formatInr(c.discount_inr)} off`, c.discount_percent && `${c.discount_percent}% off`].filter(Boolean);
  return parts.length === 2 ? `${parts.join(' or ')}, whichever is more` : parts[0] || 'No discount';
};

export default async function OffersPage() {
  const { admin } = await requireOwner();
  const [couponRead, planRead, launch] = await Promise.all([
    admin.from('coupons').select('*', { count: 'exact' }).order('created_at', { ascending: false }).limit(LATEST),
    admin.from('plans').select('slug, price_inr, is_active'),
    launchPrice(admin),
  ]);
  const coupons = (couponRead.data ?? []) as CouponRow[];
  const inDb = new Map(((planRead.data ?? []) as Pick<PlanRow, 'slug' | 'price_inr' | 'is_active'>[]).map((p) => [p.slug, p]));

  // The main plan costs what the number of paid orders says. For the others, checkout charges the database price, and the price in the code only when the plan has no row
  const table = plans.filter((p) => p.slug !== 'auto_apply_400').map((p) => {
    const row = inDb.get(p.slug);
    const counted = p.slug === LAUNCH.plan;
    const now = counted && launch ? launch.price : p.priceInr;
    return { ...p, row, counted, priceInr: now, charged: counted ? now : (row?.price_inr ?? p.priceInr), why: !isPlanOpen(p) ? 'Not opened yet' : p.priceInr > 0 && !ordersOpen ? 'The shop is not open yet' : row && !row.is_active ? 'Turned off in the database' : '' };
  });
  const rewrite = table.find((p) => p.slug === mainPlan.slug)!;
  const priced = table.filter((p) => p.charged > 0 && (p === rewrite || !p.why)).map((p) => ({ name: p.name, price: p.charged }));

  return (
    <>
      <header className="adm-head">
        <div>
          <h1>Offers</h1>
          <p>Make a discount code and share it. Customers type it in when they pay.</p>
        </div>
      </header>

      <div className={s.cols}>
        <section className="adm-sheet" aria-labelledby="codes-h">
          <header>
            <h2 id="codes-h">Discount codes</h2>
            {(couponRead.count ?? 0) > LATEST && <span className="adm-quiet">Showing the latest {LATEST}</span>}
          </header>
          {couponRead.error ? (
            <div className="notice-box is-err" role="alert">
              The codes could not be read from the database. Refresh the page in a minute. If it still fails, check Connections.
            </div>
          ) : coupons.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">{mainPlan.name} costs</th>
                    <th scope="col">Used</th>
                    <th scope="col">Ends</th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.map((c) => {
                    const state = couponState(c);
                    const price = priceWith(rewrite.charged, c);
                    return (
                      <tr key={c.code}>
                        <td data-label="Code">
                          <strong className={s.code}>{c.code}</strong>
                          <small>{worth(c)}</small>
                          {c.min_order_inr > 0 && <small>Orders of {formatInr(c.min_order_inr)} or more</small>}
                        </td>
                        <td data-label="Rewrite costs">
                          <span>{price == null ? 'Code does not apply' : formatInr(price)}</span>
                          {price != null && underHalf(rewrite.charged, price) && <small>Under half price</small>}
                        </td>
                        <td data-label="Used">{c.max_uses == null ? `${c.used_count}, no limit` : `${c.used_count} of ${c.max_uses}`}</td>
                        <td data-label="Ends">{c.expires_at ? dayYear(c.expires_at) : 'No end date'}</td>
                        <td data-label="State">
                          <div className={s.state}>
                            <span className={`status-pill ${STATE[state][1]}`}>{STATE[state][0]}</span>
                            {(state === 'on' || state === 'off') && <OfferSwitch code={c.code} on={c.is_active} />}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="adm-empty">You have no codes yet. A code shows here as soon as you create it.</p>
          )}
          <p className={`adm-quiet ${s.note}`}>A use is counted when the payment is approved. Codes cannot be deleted, so old orders keep their history. Turn a code off to stop it.</p>
        </section>

        <section className="adm-sheet" aria-labelledby="new-h">
          <header>
            <h2 id="new-h">New code</h2>
          </header>
          <OfferForm plans={priced} today={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} />
        </section>
      </div>

      <section className="adm-sheet" aria-labelledby="plans-h">
        <header>
          <h2 id="plans-h">Plans and prices</h2>
        </header>
        {planRead.error ? (
          <div className="notice-box is-err" role="alert">
            The prices could not be read from the database, so we cannot check them. Refresh the page in a minute.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Price on the site</th>
                  <th scope="col">Price charged</th>
                  <th scope="col">On sale</th>
                </tr>
              </thead>
              <tbody>
                {table.map((p) => (
                  <tr key={p.slug}>
                    <td data-label="Plan">
                      <strong>{p.name}</strong>
                    </td>
                    <td data-label="On the site">{formatInr(p.priceInr)}</td>
                    <td data-label="Charged">
                      <span>{formatInr(p.charged)}</span>
                      {p.counted && <small>{launch ? `${LAUNCH.buyers - launch.left} of the first ${LAUNCH.buyers} buyers so far, then ${formatInr(LAUNCH.after)}` : 'The buyers could not be counted, so nobody can order it now'}</small>}
                      {!p.row && !p.counted && <small>Not in the database, so the price on the site is used</small>}
                      {p.charged !== p.priceInr && (
                        <div>
                          <span className="status-pill is-err">Prices do not match</span>
                        </div>
                      )}
                    </td>
                    <td data-label="On sale">
                      <span>{p.why ? 'No' : 'Yes'}</span>
                      {p.why && <small>{p.why}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={`adm-quiet ${s.note}`}>Prices are changed in the code and the database together, so ask Claude to change them.</p>
      </section>
    </>
  );
}
