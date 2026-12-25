import { requireOwner } from '@/lib/admin/owner';

export default async function Page() {
  await requireOwner();
  return <h1>connections</h1>;
}
