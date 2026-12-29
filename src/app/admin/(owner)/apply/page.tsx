import type { Metadata } from 'next';
import ApplyDesk from '@/components/admin/ApplyDesk';
import { requireOwner } from '@/lib/admin/owner';
import { loadDesk } from '@/lib/apply/desk';
import { logError } from '@/lib/log';

export const metadata: Metadata = { title: 'Apply for customers' };

export default async function ApplyPage() {
  const { admin } = await requireOwner();
  const customers = await loadDesk(admin).catch((e) => {
    logError('admin', 'desk not read', e);
    return null;
  });
  return (
    <>
      <header className="adm-head">
        <div>
          <h1>Apply for customers</h1>
          <p>Only people who gave permission are here. Use the resume they approved and the answers they gave. Never write anything they did not tell you.</p>
        </div>
      </header>
      {customers ? <ApplyDesk customers={customers} /> : <div className="notice-box is-err">The list did not load. Reload the page.</div>}
    </>
  );
}
