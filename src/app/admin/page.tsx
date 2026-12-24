import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AdminClient from '@/components/AdminClient';
import { countOpenJobs, listCampaigns, systemStatus } from '@/lib/apply/campaign';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase, isSupabaseServerConfigured } from '@/lib/supabase/server';
import type { FulfillmentRow, OrderRow, ProfileRow } from '@/lib/supabase/types';
import '../portal.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Admin Fulfillment Panel',
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  if (!isSupabaseServerConfigured()) {
    return (
      <div className="portal-page">
        <div className="wrap">
          <h1 className="h2" style={{ marginBottom: 18 }}>
            The database is not connected
          </h1>
          <div className="notice-box is-blue" style={{ maxWidth: '60ch' }}>
            The setup steps are in the README of the project.
          </div>
        </div>
      </div>
    );
  }

  const { user, profile } = await getCurrentUserAndProfile();
  if (!user) {
    redirect('/login?next=/admin');
  }

  // Strictly restricted to profiles.role === 'admin'
  if (!profile || profile.role !== 'admin') {
    return (
      <div className="portal-page">
        <div className="wrap">
          <h1 className="h2" style={{ marginBottom: 16 }}>
            Admin access required.
          </h1>
          <p className="lead" style={{ marginBottom: 28 }}>
            This page is restricted to Flowmanic fulfillment admins.
          </p>
          <Link className="btn btn-black" href="/dashboard">
            Back to my dashboard
          </Link>
        </div>
      </div>
    );
  }

  const admin = createAdminSupabase();
  if (!admin) {
    return (
      <div className="portal-page">
        <div className="wrap">
          <div className="notice-box is-err">Missing SUPABASE_SERVICE_ROLE_KEY on server.</div>
        </div>
      </div>
    );
  }

  const [{ data: orders }, { data: fulfillments }, { data: profiles }, campaigns, openJobs] = await Promise.all([
    admin.from('orders').select('*').order('created_at', { ascending: false }),
    admin.from('service_fulfillments').select('*').order('created_at', { ascending: false }),
    admin.from('profiles').select('*').order('created_at', { ascending: false }),
    // Payments and deliveries must stay usable even when the campaign list cannot be read
    listCampaigns().catch(() => null),
    countOpenJobs().catch(() => null),
  ]);

  return (
    <div className="portal-page">
      <div className="wrap">
        <AdminClient
          initialOrders={(orders as OrderRow[]) || []}
          initialFulfillments={(fulfillments as FulfillmentRow[]) || []}
          profiles={(profiles as ProfileRow[]) || []}
          campaigns={campaigns}
          openJobs={openJobs}
          system={systemStatus()}
        />
      </div>
    </div>
  );
}
