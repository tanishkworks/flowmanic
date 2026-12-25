import type { Metadata } from 'next';
import TodayBoard from '@/components/admin/TodayBoard';
import { requireOwner } from '@/lib/admin/owner';
import { readToday } from '@/lib/admin/today';

export const metadata: Metadata = { title: 'Today' };

export default async function TodayPage() {
  const { admin } = await requireOwner();
  return <TodayBoard {...await readToday(admin)} />;
}
