import type { Metadata } from 'next';
import OrdersBoard from '@/components/admin/OrdersBoard';
import { cleanSearch, isStatus, readOrders, readWaiting } from '@/lib/admin/orders';
import { requireOwner } from '@/lib/admin/owner';
import { logError } from '@/lib/log';

export const metadata: Metadata = { title: 'Orders' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function OrdersPage({ searchParams }: { searchParams: Search }) {
  const { admin } = await requireOwner();
  const ask = await searchParams;
  const q = typeof ask.q === 'string' ? cleanSearch(ask.q) : '';
  const status = isStatus(ask.status) ? ask.status : null;
  const failed = (what: string) => (e: unknown) => {
    logError('admin', `${what} not read`, e);
    return null;
  };
  const [waiting, orders] = await Promise.all([
    readWaiting(admin).catch(failed('payments')),
    readOrders(admin, { q, status, page: Number(ask.page) }).catch(failed('orders')),
  ]);
  return <OrdersBoard waiting={waiting} orders={orders} q={q} status={status} />;
}
