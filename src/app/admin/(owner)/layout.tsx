import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import AdminNav from '@/components/admin/AdminNav';
import { requireOwner } from '@/lib/admin/owner';
import '../../portal.css';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Dashboard', robots: { index: false, follow: false } };

export default async function OwnerLayout({ children }: { children: ReactNode }) {
  const { admin, email } = await requireOwner();
  const count = async (table: string, column: string, values: string[]) =>
    (await admin.from(table).select('id', { count: 'exact', head: true }).in(column, values)).count ?? 0;
  const [payments, rewrites] = await Promise.all([
    count('orders', 'status', ['pending_verification']),
    count('service_fulfillments', 'status', ['submitted', 'in_review', 'in_progress']),
  ]);

  return (
    <div className="adm pt pt--admin">
      <aside className="adm-side">
        <Link className="adm-brand" href="/">
          Flowmanic
        </Link>
        <AdminNav badges={{ '/admin/orders': payments, '/admin/rewrites': rewrites }} />
        <p className="adm-who">
          Only this account can open the dashboard:
          <strong>{email}</strong>
        </p>
      </aside>
      <div className="adm-main">{children}</div>
    </div>
  );
}
