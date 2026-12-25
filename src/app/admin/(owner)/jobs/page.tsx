import type { Metadata } from 'next';
import Campaigns from '@/components/portal/Campaigns';
import s from '@/components/admin/jobs.module.css';
import { applicationsOpen } from '@/config/brand';
import { requireOwner } from '@/lib/admin/owner';
import { countOpenJobs, listCampaigns } from '@/lib/apply/campaign';
import type { ProfileRow } from '@/lib/supabase/types';
import { logError } from '@/lib/log';

export const metadata: Metadata = { title: 'Matched jobs' };

const failed = (e: unknown) => {
  logError('admin', 'jobs not read', e);
  return null;
};

export default async function MatchedJobsPage() {
  const { admin } = await requireOwner();
  const [campaigns, openJobs] = await Promise.all([listCampaigns().catch(failed), countOpenJobs().catch(failed)]);

  const names = new Map<string, ProfileRow>();
  let namesFailed = false;
  const ids = [...new Set(campaigns?.map((c) => c.user_id))];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from('profiles').select('id,full_name,email').in('id', ids.slice(i, i + 100));
    if (error) {
      failed(error);
      namesFailed = true;
    }
    // The table shows only the name and the email, so nothing else goes to the browser
    for (const p of data ?? []) names.set(p.id, p as ProfileRow);
  }

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Matched jobs</h1>
          <p>{applicationsOpen ? 'This plan is on sale.' : 'This plan is not on sale yet. Customers see it as opening soon.'}</p>
        </div>
      </div>
      {namesFailed ? <div className="notice-box is-err">Some customer names did not load. Reload the page to see them.</div> : null}
      {openJobs === null ? <div className="notice-box is-err">The number of open jobs did not load. Reload the page.</div> : null}
      <div className={s.desk}>
        <Campaigns campaigns={campaigns} openJobs={openJobs} names={names} />
      </div>
      {campaigns?.length === 300 ? <p className="adm-quiet">Showing the latest 300 campaigns.</p> : null}
    </>
  );
}
