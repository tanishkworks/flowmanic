import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import DashboardClient from '@/components/DashboardClient';
import { loadPortal, logRows } from '@/lib/apply/campaign';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createServerSupabase, isSupabaseServerConfigured } from '@/lib/supabase/server';
import type { FulfillmentRow, JobApplicationRow, OrderRow } from '@/lib/supabase/types';
import '../portal.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Dashboard', robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  if (!isSupabaseServerConfigured()) {
    return (
      <div className="portal-page">
        <div className="wrap">
          <h1 className="h2" style={{ marginBottom: 18, maxWidth: 'none' }}>
            Your dashboard is not open yet
          </h1>
          <p className="lead" style={{ marginBottom: 28 }}>
            Accounts are being set up. Please check back soon.
          </p>
          <Link className="btn btn-black" href="/">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) {
    redirect('/login?next=/dashboard');
  }

  const supabase = await createServerSupabase();
  if (!supabase) redirect('/login?next=/dashboard');

  const [{ data: orders }, { data: fulfillments }, { data: applications }] = await Promise.all([
    supabase.from('orders').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase
      .from('service_fulfillments')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('job_applications_log')
      .select('*')
      .eq('user_id', user.id)
      .order('applied_at', { ascending: false }),
  ]);

  const jobs = (fulfillments as FulfillmentRow[]) || [];
  const log = (applications as JobApplicationRow[]) || [];
  let portal = null;
  let portalFailed = false;
  try {
    portal = await loadPortal(user.id, jobs, log, one(search.plan));
  } catch (e) {
    // Files and orders stay reachable even when this part cannot load
    portalFailed = true;
    console.error('[dashboard]', e instanceof Error ? e.message : e);
  }

  return (
    <div className="portal-page">
      <div className="wrap">
        <DashboardClient
          key={portal?.campaign.id ?? 'none'}
          profile={profile}
          orders={(orders as OrderRow[]) || []}
          fulfillments={jobs}
          log={logRows(log)}
          portal={portal}
          portalFailed={portalFailed}
          gmailResult={one(search.gmail)}
          startTab={one(search.tab)}
          isAdmin={profile.role === 'admin'}
        />
      </div>
    </div>
  );
}
