'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Applications from '@/components/portal/Applications';
import Reads from '@/components/portal/Reads';
import Replies from '@/components/portal/Replies';
import Setup from '@/components/portal/Setup';
import { fmtDate, type PortalApplication, type PortalData } from '@/components/portal/shared';
import Today from '@/components/portal/Today';
import { usePortalTools } from '@/components/portal/tools';
import { uploadProblem } from '@/lib/supabase/upload-problem';
import { brand, EXPERIENCE_LEVELS, formatInr, isPlanOpen, planMap } from '@/config/brand';
import { needsResume } from '@/lib/admin/rewrites';
import { createClient } from '@/lib/supabase/client';
import type {
  FulfillmentRow,
  OrderRow,
  ProfileRow,
} from '@/lib/supabase/types';

interface DashboardClientProps {
  profile: ProfileRow;
  orders: OrderRow[];
  fulfillments: FulfillmentRow[];
  /** Applications added by hand, for customers without a campaign. */
  log: PortalApplication[];
  portal: PortalData | null;
  portalFailed: boolean;
  /** Set when Google sends the customer back: connected, denied or error. */
  gmailResult?: string;
  startTab?: string;
  isAdmin: boolean;
}

type TabKey = 'today' | 'applications' | 'replies' | 'setup' | 'account' | 'deliverables' | 'profile' | 'orders';

const ICONS: Partial<Record<TabKey, string>> = {
  today: 'M3 6h18v13H3zM3 6l9 7 9-7',
  applications: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
  replies: 'M10 5L3 11l7 6v-4c5 0 8 1 11 5-1-6-4-9-11-9z',
  setup: 'M3 7h10M19 7h2M3 17h2M11 17h10M16 4v6M8 14v6',
  account: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
};

const GMAIL_RESULT: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: 'Gmail is connected.' },
  denied: { text: 'Gmail is not connected, because the permission to send was not given. Press Allow Gmail and tick the box for sending email.', bad: true },
  error: { text: 'Google did not finish connecting your Gmail. Please press Allow Gmail and try again.', bad: true },
};

/** in_progress becomes In progress */
const words = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replaceAll('_', ' ');

function statusTone(status: string): string {
  if (status === 'completed' || status === 'paid' || status === 'interview') return 'is-blue';
  if (status === 'in_progress' || status === 'in_review' || status === 'viewed') return 'is-soft';
  if (status === 'pending_verification') return 'is-warn';
  if (status === 'failed' || status === 'rejected') return 'is-err';
  return '';
}

export default function DashboardClient({
  profile: initialProfile,
  orders,
  fulfillments,
  log,
  portal,
  portalFailed,
  gmailResult,
  startTab,
  isAdmin,
}: DashboardClientProps) {
  const router = useRouter();
  const tools = usePortalTools();
  const status = portal?.campaign.status;
  const tabs: TabKey[] = !portal
    ? ['deliverables', 'applications', 'profile', 'orders']
    : status === 'setup'
      ? ['setup', 'applications', 'replies', 'account']
      : ['today', 'applications', 'replies', 'setup', 'account'];
  const [wanted, setTab] = useState<TabKey>(gmailResult && gmailResult !== 'connected' && portal ? 'setup' : ((startTab as TabKey) ?? tabs[0]));
  const tab = tabs.includes(wanted) ? wanted : tabs[0];
  const applications = portal?.applications ?? log;
  const unread = portal?.replies.filter((r) => !r.read_at).length ?? 0;
  const [notice, setNotice] = useState(gmailResult ? GMAIL_RESULT[gmailResult] : undefined);

  // The result from Google is shown once and then taken out of the address
  useEffect(() => {
    if (!gmailResult) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('gmail');
    window.history.replaceState(null, '', url);
  }, [gmailResult]);

  // The last step is done: go to the page that shows what happens now
  const before = useRef(status);
  useEffect(() => {
    if (before.current === 'setup' && status === 'running') go('today');
    before.current = status;
  });

  function go(next: TabKey) {
    setTab(next);
    tools.clear();
    if (next !== 'setup') setNotice(undefined);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url);
    if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);
  }

  const tabName = (t: TabKey) =>
    ({
      today: 'Today',
      applications: portal ? 'Applications' : `Applications (${applications.length})`,
      replies: 'Replies',
      setup: 'Setup',
      account: 'Account',
      deliverables: 'My files',
      profile: 'My details',
      orders: `Orders (${orders.length})`,
    })[t];
  const show = (section: 'deliverables' | 'profile' | 'orders') => tab === section || tab === 'account';
  const [profile, setProfile] = useState<ProfileRow>(initialProfile);

  // Profile form state
  const [fullName, setFullName] = useState(profile.full_name || '');
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp_number || '');
  const [targetRoles, setTargetRoles] = useState((profile.target_roles || []).join(', '));
  const [expLevel, setExpLevel] = useState(profile.experience_level || '');
  const [locations, setLocations] = useState((profile.preferred_locations || []).join(', '));
  const [expectedCtc, setExpectedCtc] = useState(profile.expected_ctc || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedin_url || '');
  const [naukriUrl, setNaukriUrl] = useState(profile.naukri_profile_url || '');
  const [newResume, setNewResume] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [saveErr, setSaveErr] = useState('');

  const primaryFulfillment = fulfillments.find((f) => orders.find((o) => o.id === f.order_id)?.status !== 'refunded') || null;
  const price = (slug: keyof typeof planMap) => formatInr(planMap[slug].priceInr);
  const applyOpen = isPlanOpen(planMap.auto_apply_400);
  const autoApplyFulfillment =
    fulfillments.find((f) => f.applications_target > 0) || null;

  const checking = orders.filter((o) => o.status === 'pending_verification');
  /** A UPI payment we could not find. The customer can correct its reference. */
  const canCorrect = (o: OrderRow) => o.status === 'failed' && o.payment_provider === 'upi_verified';
  const notFound = orders.filter(canCorrect);
  const orderOf = (f: FulfillmentRow) => orders.find((o) => o.id === f.order_id);
  const isRefunded = (f: FulfillmentRow) => orderOf(f)?.status === 'refunded';
  const orderStatus = (o: OrderRow) => (o.status === 'pending_verification' ? 'Checking your payment' : canCorrect(o) ? 'Payment not found' : words(o.status));

  const hasRemake =
    orders.some((o) => (o.status === 'paid' || o.status === 'pending_verification') && (o.plan_slug === 'resume_remake' || o.plan_slug === 'interview_bundle')) ||
    fulfillments.some((f) => !isRefunded(f) && (f.service_type === 'resume_remake' || f.service_type === 'interview_bundle'));
  const hasAutoApply =
    orders.some((o) => o.status === 'paid' && (o.plan_slug === 'auto_apply_400' || o.plan_slug === 'interview_bundle')) ||
    fulfillments.some((f) => f.service_type === 'auto_apply_400' || f.service_type === 'interview_bundle');

  const appsDone = autoApplyFulfillment?.applications_completed ?? applications.length;

  async function downloadPrivateFile(path: string | null) {
    if (!path) return;
    const supabase = createClient();
    if (!supabase) return;
    // Opened before waiting for the link, because phones block windows that open later
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    const { data, error } = await supabase.storage.from('resumes').createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      win?.close();
      tools.say('The file did not open. Please try again.', { bad: true });
      return;
    }
    if (win) win.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  }

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaveMsg('');
    setSaveErr('');
    const supabase = createClient();
    if (!supabase) return;

    setSaving(true);
    try {
      let resumePath = profile.current_resume_path;
      if (newResume) {
        if (newResume.size > 5 * 1024 * 1024) {
          setSaveErr('Resume must be under 5 MB.');
          return;
        }
        const safeName = newResume.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        resumePath = `${profile.id}/uploads/${Date.now()}_${safeName}`;
        const { error: upErr } = await supabase.storage.from('resumes').upload(resumePath, newResume, {
          upsert: false,
        });
        if (upErr) {
          setSaveErr(uploadProblem(upErr.message));
          return;
        }
      }

      const payload = {
        full_name: fullName.trim() || null,
        whatsapp_number: whatsapp.trim() || null,
        target_roles: targetRoles
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        experience_level: expLevel,
        preferred_locations: locations
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        expected_ctc: expectedCtc.trim() || null,
        linkedin_url: linkedinUrl.trim() || null,
        naukri_profile_url: naukriUrl.trim() || null,
        current_resume_path: resumePath,
      };

      const { data, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', profile.id)
        .select('*')
        .single();

      if (error) {
        setSaveErr(error.message);
        return;
      }

      setProfile(data as ProfileRow);
      if (newResume) {
        // The team works from the order, so a new file has to be put there too
        const res = await fetch('/api/orders/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resume_path: resumePath }),
        }).catch(() => null);
        if (!res?.ok) {
          const told = await res?.json().catch(() => null);
          setSaveErr(told?.error || 'Your resume was saved, but it did not reach your order. Check your internet and save again.');
          return;
        }
      }
      setNewResume(null);
      setSaveMsg('Your details are saved.');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function onSignOut() {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  const signOut = (
    <div className="btn-row pt-exit">
      {isAdmin ? (
        <Link className="btn btn-ghost" href="/admin">
          Admin
        </Link>
      ) : null}
      <button type="button" className="btn btn-ghost" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  );

  return (
    <div className={portal ? 'pt pt--app' : 'pt'}>
      {!portal ? (
        <div className="pt-title pt-band">
          <h1 className="h2">Welcome{profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}.</h1>
          {signOut}
        </div>
      ) : null}

      <nav className="tab-row pt-tabs" aria-label="Dashboard">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            aria-current={tab === t ? 'page' : undefined}
            className={tab === t ? 'tab-btn is-active' : 'tab-btn'}
            onClick={() => go(t)}
          >
            {portal && ICONS[t] ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONS[t]} />
              </svg>
            ) : null}
            {tabName(t)}
            {t === 'replies' && unread ? (
              <b>
                {unread}
                <span className="sr-only"> new</span>
              </b>
            ) : null}
          </button>
        ))}
      </nav>

      {notice ? (
        <div className={`notice-box ${notice.bad ? 'is-err' : 'is-blue'}`} role="status">
          {notice.text}
        </div>
      ) : null}
      {portalFailed ? (
        <div className="notice-box is-err" role="alert">
          Your jobs did not load. Please reload the page in a minute. Your files and orders are below.
        </div>
      ) : null}
      {portal && portal.campaigns.length > 1 ? (
        <p className="pt-plans">
          Your plans:{' '}
          {portal.campaigns.map((c) => (
            <Link key={c.id} href={`/dashboard?plan=${c.id}`} aria-current={c.id === portal.campaign.id ? 'true' : undefined}>
              Started {fmtDate(c.created_at)}
            </Link>
          ))}
        </p>
      ) : null}

      {checking.map((o) => (
        <div key={o.id} className="notice-box is-blue" role="status">
          <strong>We are checking your payment.</strong> Order {o.id.slice(0, 8)}, {formatInr(o.amount_inr)}
          {o.payment_reference ? `, reference ${o.payment_reference}` : ''}. A person does this within {brand.paymentCheckHours} hours and we email you. Please do not pay
          again.
        </div>
      ))}
      {notFound.map((o) => (
        <div key={o.id} className="notice-box is-err">
          We could not find your payment for order {o.id.slice(0, 8)}
          {o.payment_reference ? `, reference ${o.payment_reference}` : ''}. If you paid, do not pay again.{' '}
          <Link href={`/checkout/${o.plan_slug}?order=${o.id}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
            Send the right reference
          </Link>
        </div>
      ))}
      {fulfillments
        .filter((f) => needsResume(f, orderOf(f)))
        .map((f) => (
          <div key={f.id} className="notice-box is-blue">
            We need your current resume to start your rewrite.{' '}
            <button type="button" className="pt-link" onClick={() => go(portal ? 'setup' : 'profile')}>
              Upload it now
            </button>
          </div>
        ))}

      {/* Unpaid orders: let people come back and finish paying */}
      {orders
        .filter((o) => o.status === 'created')
        .slice(0, 1)
        .map((o) => (
          <div key={o.id} className="notice-box is-blue">
            Your {planMap[o.plan_slug]?.name || o.plan_slug} order{isPlanOpen(planMap[o.plan_slug]) ? ` (${formatInr(o.amount_inr)})` : ''} is waiting for payment. Already
            paid?{' '}
            <Link href={`/checkout/${o.plan_slug}?order=${o.id}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
              Pay or submit your payment proof
            </Link>
          </div>
        ))}

      {/* One-Click Upsell for Resume Remake buyers */}
      {hasRemake && !hasAutoApply && applyOpen ? (
        <div className="upsell-banner">
          <div>
            <h3>Add matched jobs for {price('auto_apply_400')}</h3>
            <p>
              We find open jobs that fit you. Each link is listed here with your answers ready to copy.
            </p>
          </div>
          <Link className="btn btn-black" href="/checkout/auto_apply_400">
            Add matched jobs
          </Link>
        </div>
      ) : null}

      {!portal && tab === 'deliverables' ? (
          <div className="dash-kpis">
        <div className="kpi-card">
          <small>Current plan</small>
          <strong>
            {primaryFulfillment ? planMap[primaryFulfillment.service_type].shortName : 'None yet'}
          </strong>
          {primaryFulfillment ? (
            <span className={`status-pill ${statusTone(primaryFulfillment.status)}`}>
              {words(primaryFulfillment.status)}
            </span>
          ) : (
            <Link href="/resume-check">
              Check my resume, free
            </Link>
          )}
        </div>

        {hasAutoApply ? (
        <div className="kpi-card">
          <small>Applications</small>
          <strong>
            {appsDone}
          </strong>
        </div>
        ) : null}

        <div className="kpi-card">
          <small>Orders</small>
          <strong>{orders.length}</strong>
          <span style={{ fontSize: 16, color: 'var(--muted)' }}>
            {orders.filter((o) => o.status === 'paid').length} paid
          </span>
        </div>
      </div>
      ) : null}

      {portal && tab === 'today' ? <Today data={portal} tools={tools} goTo={(t) => go(t as TabKey)} /> : null}
      {portal && tab === 'setup' ? (
        <Setup
          data={portal}
          userId={profile.id}
          fulfillment={fulfillments.find((f) => f.id === portal.campaign.fulfillment_id)}
          onDownload={downloadPrivateFile}
          tools={tools}
        />
      ) : null}
      {tab === 'applications' ? (
        <Applications rows={applications} csvUrl={portal ? `/api/campaign/${portal.campaign.id}/export` : null} tools={tools} />
      ) : null}
      {portal && tab === 'replies' ? <Replies replies={portal.replies} applications={portal.applications} tools={tools} /> : null}
      {tab === 'account' ? (
        <div className="pt-title pt-band">
          <h1 className="h2">Account</h1>
          {signOut}
        </div>
      ) : null}

      {/* Tab 1: Deliverables */}
      {show('deliverables') ? (
        <div>
          {fulfillments.length === 0 ? (
            <div className="panel-box">
              <h3>{checking.length ? 'Your files will appear here' : 'Nothing here yet'}</h3>
              <p style={{ color: 'var(--body)', marginBottom: 20 }}>
                {checking.length ? `Work starts when your payment is confirmed. The rewrite is ready within ${brand.remakeTurnaroundHours} hours after that, once we have your resume.` : 'See the text hiring software finds in your resume. It is free and takes a few seconds. When you order something, your files appear here.'}
              </p>
              <div className="btn-row">
                <Link className="btn btn-black" href="/resume-check">
                  Check my resume
                </Link>
                {!hasRemake && !notFound.length ? (
                  <Link className="btn btn-ghost" href="/checkout/resume_remake">
                    Get it rewritten, {price('resume_remake')}
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            fulfillments.map((f, i) => (
              <div key={f.id} className="panel-box">
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                  <h3 style={{ margin: 0 }}>{planMap[f.service_type].name}</h3>
                  <span className={`status-pill ${isRefunded(f) ? '' : statusTone(f.status)}`}>{isRefunded(f) ? 'Refunded' : words(f.status)}</span>
                </div>

                {f.audit_notes?.summary ? (
                  <p style={{ marginBottom: 14, color: 'var(--body)' }}>{f.audit_notes.summary}</p>
                ) : null}

                <div className="btn-row">
                  {f.audit_pdf_path ? (
                    <button
                      type="button"
                      className="btn btn-black"
                      onClick={() => downloadPrivateFile(f.audit_pdf_path)}
                    >
                      Download report
                    </button>
                  ) : null}
                  {f.delivered_resume_path ? (
                    <button
                      type="button"
                      className="btn btn-black"
                      onClick={() => downloadPrivateFile(f.delivered_resume_path)}
                    >
                      Download resume, PDF
                    </button>
                  ) : null}
                  {f.delivered_docx_path ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => downloadPrivateFile(f.delivered_docx_path)}
                    >
                      Download resume, Word
                    </button>
                  ) : null}
                  {f.live_tracker_url ? (
                    <a
                      className="btn btn-ghost"
                      href={f.live_tracker_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open Google Sheet
                    </a>
                  ) : null}
                  {!f.audit_pdf_path && !f.delivered_resume_path && !f.delivered_docx_path ? (
                    <span style={{ fontSize: 17, color: 'var(--muted)' }}>
                      {isRefunded(f) ? 'We refunded this order, so no files are coming.' : f.service_type === 'auto_apply_400' ? 'This plan has no files. The resume we send is in Setup.' : 'Your files will appear here when they are ready.'}
                    </span>
                  ) : null}
                </div>
                {f.service_type !== 'auto_apply_400' && (f.intake_data?.resume_path || f.delivered_resume_path) ? (
                  <Reads fulfillment={f} open={!portal && i === 0} />
                ) : null}
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* Tab 3: Profile & Intake */}
      {show('profile') ? (
        <div className="panel-box">
          <h3>My details</h3>
          {saveErr ? <div className="notice-box is-err">{saveErr}</div> : null}
          {saveMsg ? <div className="notice-box is-blue">{saveMsg}</div> : null}

          <form className="form" onSubmit={onSaveProfile}>
            <div className="field">
              <label htmlFor="pf-name">Full name</label>
              <input id="pf-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pf-wa">WhatsApp number</label>
              <input id="pf-wa" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
            </div>
            {portal ? (
              <p className="pt-hint full">Your job roles, cities and resume are in Setup.</p>
            ) : (
              <>
            <div className="field">
              <label htmlFor="pf-roles">Roles you want, separated by commas</label>
              <input
                id="pf-roles"
                placeholder="Accountant, Sales Manager, Backend Developer"
                value={targetRoles}
                onChange={(e) => setTargetRoles(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pf-exp">Experience</label>
              <select id="pf-exp" value={expLevel} onChange={(e) => setExpLevel(e.target.value)}>
                {/* A choice saved before the list changed stays as it is */}
                {[...new Set([expLevel, ...EXPERIENCE_LEVELS])].map((x) => (
                  <option key={x} value={x}>
                    {x || 'Choose'}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pf-loc">Cities</label>
              <input id="pf-loc" value={locations} onChange={(e) => setLocations(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pf-ctc">Expected salary</label>
              <input
                id="pf-ctc"
                placeholder="6 to 8 lakh a year"
                value={expectedCtc}
                onChange={(e) => setExpectedCtc(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pf-li">LinkedIn link</label>
              <input id="pf-li" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pf-nk">Naukri profile link</label>
              <input id="pf-nk" value={naukriUrl} onChange={(e) => setNaukriUrl(e.target.value)} />
            </div>
            <div className="field full">
              <label htmlFor="pf-resume">Upload a new resume (PDF or Word, up to 5 MB)</label>
              <div className="file-drop">
                <input
                  id="pf-resume"
                  type="file"
                  accept=".pdf,.docx"
                  onChange={(e) => setNewResume(e.target.files?.[0] || null)}
                />
                {profile.current_resume_path ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ alignSelf: 'flex-start', marginTop: 6 }}
                    onClick={() => downloadPrivateFile(profile.current_resume_path)}
                  >
                    Open my uploaded resume
                  </button>
                ) : null}
              </div>
            </div>
              </>
            )}
            <div className="field full">
              <button type="submit" className="btn btn-black btn-lg" disabled={saving}>
                {saving ? 'Saving...' : 'Save my details'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Tab 4: Orders & Upgrades */}
      {show('orders') ? (
        <div className="panel-box">
          <h3>Orders</h3>
          {orders.length === 0 ? (
            <p style={{ color: 'var(--body)', marginBottom: 20 }}>No orders yet.</p>
          ) : (
            <div className="table-wrap" style={{ marginBottom: 28 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td data-label="Order"><code>{o.id.slice(0, 8)}</code></td>
                      <td data-label="Plan">{planMap[o.plan_slug]?.name || o.plan_slug}</td>
                      <td data-label="Amount">{formatInr(o.amount_inr)}</td>
                      <td data-label="Reference">{o.payment_reference || o.provider_payment_id || 'None'}</td>
                      <td data-label="Status">
                        <span className={`status-pill ${statusTone(o.status)}`}>
                          {orderStatus(o)}
                        </span>
                        {o.status === 'created' || canCorrect(o) ? (
                          <Link
                            href={`/checkout/${o.plan_slug}?order=${o.id}`}
                            style={{ marginLeft: 10, fontWeight: 700, textDecoration: 'underline' }}
                          >
                            {o.status === 'created' ? 'Pay now' : 'Send the right reference'}
                          </Link>
                        ) : null}
                      </td>
                      <td data-label="Date">{new Date(o.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="btn-row">
            {!hasRemake && !notFound.length ? (
              <Link className="btn btn-black" href="/checkout/resume_remake">
                Get my resume rewritten, {price('resume_remake')}
              </Link>
            ) : null}
            {!hasAutoApply && applyOpen ? (
              <Link className="btn btn-black" href="/checkout/auto_apply_400">
                Add matched jobs, {price('auto_apply_400')}
              </Link>
            ) : null}
            {!hasRemake && !hasAutoApply && applyOpen ? (
              <Link className="btn btn-ghost" href="/checkout/interview_bundle">
                Get both, {price('interview_bundle')}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="pt-note" data-bad={tools.note?.bad || undefined} role="status" aria-live="polite">
        {tools.note ? (
          <div>
            <p>{tools.note.text}</p>
            {tools.note.undo ? (
              <button type="button" onClick={tools.note.undo}>
                Undo
              </button>
            ) : (
              <button type="button" onClick={tools.clear}>
                Close
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
