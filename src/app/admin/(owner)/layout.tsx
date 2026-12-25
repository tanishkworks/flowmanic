import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import AdminNav from '@/components/admin/AdminNav';
import { requireOwner } from '@/lib/admin/owner';
import { readRewrites } from '@/lib/admin/today';
import '../../portal.css';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Dashboard', robots: { index: false, follow: false } };

export default async function OwnerLayout({ children }: { children: ReactNode }) {
  const { admin, email } = await requireOwner();
  // A number that cannot be read is left off. The pages themselves say what went wrong.
  const [payments, rewrites] = await Promise.all([
    admin.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'pending_verification'),
    readRewrites(admin).catch(() => null),
  ]);

  return (
    <div className="adm pt pt--admin">
      <aside className="adm-side">
        <Link className="adm-brand" href="/">
          Flowmanic
        </Link>
        <AdminNav badges={{ '/admin/orders': payments.count ?? 0, '/admin/rewrites': rewrites?.count ?? 0 }} />
        <p className="adm-who">
          Only this account can open the dashboard:
          <strong>{email}</strong>
        </p>
      </aside>
      <div className="adm-main">{children}</div>
    </div>
  );
}
