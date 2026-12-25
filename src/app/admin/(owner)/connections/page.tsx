import type { Metadata } from 'next';
import ConnectionsBoard from '@/components/admin/ConnectionsBoard';
import { applicationsOpen, brand } from '@/config/brand';
import { googleSignIn, ordersOpen } from '@/config/siteMode';
import { fromSettings, GITHUB, problemsFirst, VERCEL, VERCEL_SETTINGS } from '@/lib/admin/connections';
import { requireOwner } from '@/lib/admin/owner';

export const metadata: Metadata = { title: 'Connections' };

export default async function ConnectionsPage() {
  await requireOwner();
  const notes = {
    sell: ordersOpen ? '' : 'The shop is still closed: visitors see “Orders open soon”. Opening it is a switch in the code, not something on this page.',
    team: 'One working way to alert you is enough.',
    later: applicationsOpen ? 'The matched jobs plans are on sale, so customers count on these.' : 'The matched jobs plans are not on sale, so none of this is urgent.',
  };
  return (
    <ConnectionsBoard
      initial={problemsFirst(fromSettings(process.env, { googleSignIn }))}
      notes={notes}
      settingsUrl={VERCEL_SETTINGS}
      useful={[
        { name: 'Code (GitHub)', about: 'Every version of the site’s code.', label: 'Open GitHub', href: GITHUB },
        { name: 'Visits (Vercel Analytics)', about: 'How many people came, and which pages they opened.', label: 'Open visits', href: `${VERCEL}/analytics` },
        { name: 'Google Search Console', about: 'What people typed into Google before they saw your site.', label: 'Open Search Console', href: 'https://search.google.com/search-console' },
        { name: 'LinkedIn page', about: 'Your company page, linked at the bottom of the site.', label: 'Open LinkedIn', href: brand.linkedinUrl },
      ]}
    />
  );
}
