import type { Metadata } from 'next';
import Link from 'next/link';
import RewriteJob from '@/components/admin/RewriteJob';
import RewriteQueue from '@/components/admin/RewriteQueue';
import s from '@/components/admin/rewrites.module.css';
import { brand } from '@/config/brand';
import { requireOwner } from '@/lib/admin/owner';
import { loadJob, loadQueue } from './load';
import { logError } from '@/lib/log';

export const metadata: Metadata = { title: 'Rewrites' };

const failed = (e: unknown) => {
  logError('admin', 'rewrites not read', e);
  return 'failed' as const;
};

export default async function RewritesPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { admin } = await requireOwner();
  const asked = [(await searchParams).id].flat()[0];
  const queue = await loadQueue(admin).catch(failed);
  const list = queue === 'failed' ? null : queue;
  // On a computer the most urgent job is open from the start. A phone shows the list first.
  const id = asked ?? list?.items.find((x) => x.group === 'todo')?.id;
  const job = id ? await loadJob(admin, id).catch(failed) : null;
  const late = list?.items.filter((x) => x.left !== null && x.left < 0).length ?? 0;

  return (
    <>
      <div className={`adm-head ${s.head}`} data-open={asked ? true : undefined}>
        <div>
          <h1>Rewrites</h1>
          <p>
            Each customer is promised their files within {brand.remakeTurnaroundHours} hours of a confirmed payment and their resume.
            {late ? ` ${late} ${late === 1 ? 'is' : 'are'} late.` : ''}
          </p>
        </div>
      </div>
      <div className="adm-cols adm-cols--queue">
        <div className={s.queueSide} data-open={asked ? true : undefined}>
          {list ? (
            <RewriteQueue key={job && job !== 'failed' ? job.group : 'none'} items={list.items} openCut={list.openCut} doneCut={list.doneCut} current={id} start={asked && job && job !== 'failed' ? job.group : 'todo'} />
          ) : (
            <div className="notice-box is-err">The list of rewrites did not load. Reload the page. If it keeps failing, check the database under Connections.</div>
          )}
        </div>
        <div className={s.jobSide} data-open={asked ? true : undefined}>
          {asked ? (
            <Link className={`pt-link ${s.back}`} href="/admin/rewrites">
              Back to all rewrites
            </Link>
          ) : null}
          {job === 'failed' ? (
            <div className="notice-box is-err">This job did not load. Reload the page. Nothing was changed.</div>
          ) : job ? (
            <RewriteJob key={job.id} job={job} />
          ) : asked ? (
            <div className="notice-box is-err">We could not find this job. Choose one from the list.</div>
          ) : (
            <div className="adm-sheet">
              <p className="adm-empty">Choose a customer from the list to open their job.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
