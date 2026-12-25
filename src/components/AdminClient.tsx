'use client';

import { useState } from 'react';
import Campaigns from '@/components/portal/Campaigns';
import Reads from '@/components/portal/Reads';
import { brand, formatInr, planMap, whatsappUrl } from '@/config/brand';
import type { AdminCampaign, SystemCheck } from '@/lib/apply/campaign';
import { incomeInr, isTrialOrder } from '@/lib/payments/income';
import { createClient } from '@/lib/supabase/client';
import type { FulfillmentRow, FulfillmentStatus, JobPlatform, OrderRow, OrderStatus, ProfileRow } from '@/lib/supabase/types';

interface AdminClientProps {
  initialOrders: OrderRow[];
  initialFulfillments: FulfillmentRow[];
  profiles: ProfileRow[];
  /** null when the list could not be read */
  campaigns: AdminCampaign[] | null;
  system: SystemCheck[];
  openJobs: number | null;
}

const WORK: Record<FulfillmentStatus, string> = { submitted: 'New', in_review: 'Being checked', in_progress: 'In progress', completed: 'Done' };
const PAY: Record<OrderStatus, { text: string; tone: string }> = {
  created: { text: 'Not paid yet', tone: '' },
  pending_verification: { text: 'Check payment', tone: 'is-err' },
  paid: { text: 'Paid', tone: 'is-blue' },
  failed: { text: 'Failed', tone: 'is-err' },
  refunded: { text: 'Refunded', tone: 'is-warn' },
};

export default function AdminClient({
  initialOrders,
  initialFulfillments,
  profiles,
  campaigns,
  system,
  openJobs,
}: AdminClientProps) {
  const [orders, setOrders] = useState<OrderRow[]>(initialOrders);
  const [fulfillments, setFulfillments] = useState<FulfillmentRow[]>(initialFulfillments);
  const [tab, setTab] = useState<'pending' | 'fulfillments' | 'campaigns' | 'orders'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialFulfillments[0]?.id ?? null);
  const [csvText, setCsvText] = useState('');

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const pendingOrders = orders.filter((o) => o.status === 'pending_verification');
  const paidRevenue = incomeInr(orders);

  const selected = fulfillments.find((f) => f.id === selectedId) || null;

  async function closeOrder(orderId: string, action: 'reject' | 'refund') {
    const ask =
      action === 'reject'
        ? 'Reject this payment? Do this only if the money is not in your account.'
        : 'Mark as refunded? Send the money back first. This stops the work on the order.';
    if (!window.confirm(ask)) return;
    setBusyId(orderId);
    setMsg('');
    setErr('');
    try {
      const res = await fetch('/api/admin/orders/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: orderId, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || 'That did not work. Please try again.');
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: data.status } : o)));
      setMsg(`Order ${orderId.slice(0, 8)} is ${action === 'reject' ? 'rejected' : 'marked as refunded'}.`);
    } finally {
      setBusyId(null);
    }
  }

  async function approveOrder(orderId: string) {
    setBusyId(orderId);
    setMsg('');
    setErr('');
    try {
      const res = await fetch('/api/admin/orders/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || 'Approval failed.');
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'paid' } : o)));
      setMsg(`Order ${orderId.slice(0, 8)} marked paid & dashboard unlocked.`);
    } finally {
      setBusyId(null);
    }
  }

  async function downloadFile(path: string | null) {
    if (!path) return;
    const supabase = createClient();
    if (!supabase) return;
    const { data } = await supabase.storage.from('resumes').createSignedUrl(path, 120);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function uploadDeliverable(f: FulfillmentRow, kind: 'audit' | 'resume' | 'docx', file: File) {
    const supabase = createClient();
    if (!supabase) return;
    setBusyId(f.id);
    setErr('');
    setMsg('');
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${f.user_id}/deliverables/${kind}_${Date.now()}_${safeName}`;
      const { error: upErr } = await supabase.storage.from('resumes').upload(path, file, { upsert: false });
      if (upErr) {
        setErr(upErr.message);
        return;
      }
      const field =
        kind === 'audit'
          ? { audit_pdf_path: path }
          : kind === 'docx'
            ? { delivered_docx_path: path }
            : { delivered_resume_path: path };
      const { data, error } = await supabase
        .from('service_fulfillments')
        .update(field)
        .eq('id', f.id)
        .select('*')
        .single();
      if (error) {
        setErr(error.message);
        return;
      }
      setFulfillments((prev) => prev.map((row) => (row.id === f.id ? (data as FulfillmentRow) : row)));
      setMsg(`${kind === 'audit' ? 'Audit PDF' : kind === 'docx' ? 'Remade Resume DOCX' : 'Remade Resume PDF'} uploaded.`);
    } finally {
      setBusyId(null);
    }
  }

  async function updateFulfillment(f: FulfillmentRow, patch: Partial<FulfillmentRow>) {
    const supabase = createClient();
    if (!supabase) return;
    setBusyId(f.id);
    setErr('');
    setMsg('');
    try {
      const { data, error } = await supabase
        .from('service_fulfillments')
        .update(patch)
        .eq('id', f.id)
        .select('*')
        .single();
      if (error) {
        setErr(error.message);
        return;
      }
      setFulfillments((prev) => prev.map((row) => (row.id === f.id ? (data as FulfillmentRow) : row)));
      setMsg('Fulfillment updated.');
    } finally {
      setBusyId(null);
    }
  }

  /** Marks a rewrite as done. The server checks the file is there and emails the customer. */
  async function finish(f: FulfillmentRow) {
    setBusyId(f.id);
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/admin/fulfillments/ready', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: f.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || 'That did not work. Please try again.');
        return;
      }
      setFulfillments((prev) => prev.map((row) => (row.id === f.id ? (data.fulfillment as FulfillmentRow) : row)));
      setMsg(data.emailed ? 'Done. The customer got an email.' : 'Done, but no email went out. Tell the customer yourself.');
    } finally {
      setBusyId(null);
    }
  }

  /** Reads every box each time, so two quick saves cannot undo each other. */
  function saveNotes(f: FulfillmentRow, boxes: HTMLFieldSetElement) {
    const typed = Array.from(boxes.querySelectorAll('input'), (x) => x.value.trim());
    const saved = [0, 1, 2].map((i) => f.audit_notes?.flaws?.[i] ?? '').concat(f.audit_notes?.rewritten_bullet ?? '');
    if (typed.every((v, i) => v === saved[i])) return;
    updateFulfillment(f, { audit_notes: { ...f.audit_notes, flaws: typed.slice(0, 3), rewritten_bullet: typed[3] } });
  }

  async function importCsvJobs(f: FulfillmentRow) {
    const supabase = createClient();
    if (!supabase || !csvText.trim()) return;
    setBusyId(f.id);
    setErr('');
    setMsg('');
    try {
      const rows = csvText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [company, title, platform, url] = line.split(',').map((c) => c.trim());
          const validPlatform: JobPlatform =
            platform === 'LinkedIn' || platform === 'Naukri' || platform === 'Wellfound' || platform === 'Other' ? platform : 'Email';
          return {
            fulfillment_id: f.id,
            user_id: f.user_id,
            company_name: company || 'Unknown Company',
            job_title: title || 'Role',
            platform: validPlatform,
            job_url: url || null,
            status: 'applied',
          };
        });

      const { error } = await supabase.from('job_applications_log').insert(rows);
      if (error) {
        setErr(error.message);
        return;
      }
      await updateFulfillment(f, { applications_completed: (f.applications_completed || 0) + rows.length });
      setCsvText('');
      setMsg(`Imported ${rows.length} applied jobs into tracker.`);
    } finally {
      setBusyId(null);
    }
  }

  const toDo = (types: string[]) => fulfillments.filter((f) => types.includes(f.service_type) && f.status !== 'completed').length;
  const stuck = campaigns?.filter((c) => c.status === 'stopped' || c.gmail === 'reconnect').length ?? 0;
  const running = campaigns?.filter((c) => c.status === 'running').length ?? 0;
  const now: { n: number; text: string; to: typeof tab }[] = [
    { n: pendingOrders.length, text: pendingOrders.length === 1 ? 'payment to check' : 'payments to check', to: 'pending' },
    { n: toDo(['resume_remake']) + fulfillments.filter((f) => f.service_type === 'interview_bundle' && !f.delivered_resume_path).length, text: 'rewrites to deliver', to: 'fulfillments' },
    { n: stuck, text: 'campaigns that need a look', to: 'campaigns' },
  ];

  // Free checks are instant now. Older ones that a person promised to answer still show until they are done
  const oldChecks = toDo(['free_audit']);
  if (oldChecks) now.splice(1, 0, { n: oldChecks, text: oldChecks === 1 ? 'older free check to send' : 'older free checks to send', to: 'fulfillments' });

  return (
    <div className="pt pt--admin">
      <div className="pt-band">
        <h1 className="h2">{now.some((x) => x.n) ? 'What needs you now' : 'Nothing is waiting for you'}</h1>
        <ul className="ad-now">
          {now.map((x) => (
            <li key={x.text} data-look={x.n ? true : undefined}>
              <button type="button" onClick={() => setTab(x.to)}>
                <strong>{x.n}</strong>
                {x.text}
              </button>
            </li>
          ))}
        </ul>
        <p className="ad-money">
          <strong>{formatInr(paidRevenue)}</strong> paid so far. {running} {running === 1 ? 'campaign is' : 'campaigns are'} running.{' '}
          {system.some((x) => !x.ready) ? (
            <button type="button" className="pt-link" onClick={() => setTab('campaigns')}>
              {system.filter((x) => !x.ready).length} settings are missing
            </button>
          ) : null}
        </p>
      </div>

      {err ? <div className="notice-box is-err">{err}</div> : null}
      {msg ? <div className="notice-box is-blue">{msg}</div> : null}

      <div className="tab-row">
        <button
          type="button"
          className={tab === 'pending' ? 'tab-btn is-active' : 'tab-btn'}
          onClick={() => setTab('pending')}
        >
          Payments ({pendingOrders.length})
        </button>
        <button
          type="button"
          className={tab === 'fulfillments' ? 'tab-btn is-active' : 'tab-btn'}
          onClick={() => setTab('fulfillments')}
        >
          Fulfillments ({fulfillments.length})
        </button>
        <button
          type="button"
          className={tab === 'campaigns' ? 'tab-btn is-active' : 'tab-btn'}
          onClick={() => setTab('campaigns')}
        >
          Campaigns ({campaigns?.length ?? 0})
        </button>
        <button
          type="button"
          className={tab === 'orders' ? 'tab-btn is-active' : 'tab-btn'}
          onClick={() => setTab('orders')}
        >
          All orders ({orders.length})
        </button>
      </div>

      {tab === 'pending' ? (
        <div className="panel-box">
          <h3>Payments to check</h3>
          {pendingOrders.length === 0 ? (
            <p>No payments are waiting. When a customer sends a UPI reference, it shows up here.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Reference</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingOrders.map((o) => {
                    const p = profileMap.get(o.user_id);
                    return (
                      <tr key={o.id}>
                        <td data-label="Order"><code>{o.id.slice(0, 8)}</code></td>
                        <td data-label="Customer">
                          <strong>{p?.full_name || 'User'}</strong>
                          <small>{p?.email}</small>
                        </td>
                        <td data-label="Plan">{planMap[o.plan_slug]?.shortName || o.plan_slug}</td>
                        <td data-label="Amount">{formatInr(o.amount_inr)}</td>
                        <td data-label="Reference">
                          <div>{o.payment_reference || 'None'}</div>
                          {o.payment_proof_path ? (
                            <button
                              type="button"
                              className="pt-link"
                              onClick={() => downloadFile(o.payment_proof_path)}
                            >
                              View proof
                            </button>
                          ) : null}
                        </td>
                        <td data-label="Action">
                          <button
                            type="button"
                            className="btn btn-black"
                            disabled={busyId === o.id}
                            onClick={() => approveOrder(o.id)}
                          >
                            {busyId === o.id ? 'Unlocking...' : 'Approve & Unlock'}
                          </button>
                          <button
                            type="button"
                            className="pt-link"
                            style={{ marginLeft: 12 }}
                            disabled={busyId === o.id}
                            onClick={() => closeOrder(o.id, 'reject')}
                          >
                            Reject
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'fulfillments' ? (
        <div className="checkout-grid">
          <div className="panel-box">
            <h3>Customers</h3>
            {fulfillments.length === 0 ? <p>No customers yet. Paid orders show up here.</p> : null}
            <div className="ad-queue">
              {fulfillments.map((f) => {
                const p = profileMap.get(f.user_id);
                return (
                  <button key={f.id} type="button" aria-pressed={selectedId === f.id} onClick={() => setSelectedId(f.id)}>
                    <span>
                      <strong>{p?.full_name || f.intake_data?.full_name || 'Customer'}</strong>
                      <small>
                        {planMap[f.service_type].shortName}, {f.intake_data?.target_role || 'no role given'}
                      </small>
                    </span>
                    <span className={`status-pill ${f.status === 'submitted' ? 'is-err' : f.status === 'completed' ? 'is-soft' : 'is-warn'}`}>{WORK[f.status]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {selected ? (
            <div className="panel-box">
              {(() => {
                const p = profileMap.get(selected.user_id);
                const waNum = p?.whatsapp_number || selected.intake_data?.whatsapp_number || '';
                const waMsg = `Hi ${p?.full_name || 'there'}, quick update on your Flowmanic ${planMap[selected.service_type].name}: status is now ${selected.status.replaceAll('_', ' ')}. Check your dashboard at ${brand.url}/dashboard`;
                return (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                      <h3 style={{ margin: 0 }}>{p?.full_name || 'Candidate'}</h3>
                      {waNum ? (
                        <a
                          className="btn btn-black"
                          href={whatsappUrl(waMsg, waNum)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open WhatsApp
                        </a>
                      ) : null}
                    </div>

                    <dl className="ad-facts">
                      {(
                        [
                          ['Email', p?.email || selected.intake_data?.email],
                          ['Role', selected.intake_data?.target_role],
                          ['Experience', selected.intake_data?.experience_level],
                          ['Cities', selected.intake_data?.preferred_locations],
                          ['Notes', selected.intake_data?.notes],
                        ] as const
                      ).map(([k, v]) =>
                        v ? (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ) : null,
                      )}
                    </dl>
                    <div style={{ marginBottom: 24 }}>
                      {selected.intake_data?.resume_path || p?.current_resume_path ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => downloadFile(selected.intake_data?.resume_path || p?.current_resume_path || null)}
                        >
                          Download candidate resume
                        </button>
                      ) : null}
                    </div>

                    {selected.service_type !== 'auto_apply_400' && selected.intake_data?.resume_path ? (
                      <Reads key={`${selected.id}${selected.delivered_resume_path}`} fulfillment={{ ...selected, audit_notes: null }} />
                    ) : null}

                    {/* The key resets every box when another customer is picked, so a value is never saved to the wrong person */}
                    <div className="form" key={selected.id} style={{ marginBottom: 20 }}>
                      <div className="field">
                        <label htmlFor="ad-1">Status</label>
                        <select
                          id="ad-1"
                          value={selected.status}
                          onChange={(e) =>
                            e.target.value === 'completed' && ['resume_remake', 'interview_bundle'].includes(selected.service_type)
                              ? finish(selected)
                              : updateFulfillment(selected, { status: e.target.value as FulfillmentStatus })
                          }
                        >
                          <option value="submitted">New</option>
                          <option value="in_review">Being checked</option>
                          <option value="in_progress">In progress</option>
                          <option value="completed">Done</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="ad-2">Applications sent</label>
                        <input
                          id="ad-2"
                          type="number"
                          defaultValue={selected.applications_completed}
                          onBlur={(e) =>
                            updateFulfillment(selected, { applications_completed: Number(e.target.value) || 0 })
                          }
                        />
                      </div>
                      {selected.service_type !== 'auto_apply_400' ? (
                        <fieldset className="field full ad-flaws" onBlur={(e) => saveNotes(selected, e.currentTarget)}>
                          <legend>Problems found in the resume</legend>
                          <p className="pt-hint">Up to three. The customer sees each one as soon as you leave the box.</p>
                          {[0, 1, 2].map((i) => (
                            <input
                              key={i}
                              type="text"
                              maxLength={300}
                              aria-label={`Problem ${i + 1}`}
                              placeholder={i ? undefined : 'The skills are inside a picture, so they are not read.'}
                              defaultValue={selected.audit_notes?.flaws?.[i] ?? ''}
                            />
                          ))}
                          <label htmlFor="ad-3">One line, rewritten</label>
                          <input id="ad-3" type="text" maxLength={500} defaultValue={selected.audit_notes?.rewritten_bullet ?? ''} />
                        </fieldset>
                      ) : null}
                      <div className="field full">
                        <label htmlFor="ad-5">Google Sheet link</label>
                        <input
                          id="ad-5"
                          type="url"
                          placeholder="https://docs.google.com/spreadsheets/..."
                          defaultValue={selected.live_tracker_url || ''}
                          onBlur={(e) =>
                            updateFulfillment(selected, { live_tracker_url: e.target.value.trim() || null })
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ad-6">Resume check report, PDF</label>
                        <input
                          id="ad-6"
                          type="file"
                          accept=".pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadDeliverable(selected, 'audit', f);
                          }}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ad-7">Rewritten resume, PDF</label>
                        <input
                          id="ad-7"
                          type="file"
                          accept=".pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadDeliverable(selected, 'resume', f);
                          }}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ad-8">Rewritten resume, Word</label>
                        <input
                          id="ad-8"
                          type="file"
                          accept=".docx"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadDeliverable(selected, 'docx', f);
                          }}
                        />
                      </div>
                      <div className="field full">
                        <label htmlFor="ad-9">Add applications, one per line: Company,Role,Email or job site,Link</label>
                        <textarea
                          id="ad-9"
                          placeholder="Acme India,Backend Intern,Email,https://acme.example/careers"
                          value={csvText}
                          onChange={(e) => setCsvText(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-black"
                          style={{ alignSelf: 'flex-start', marginTop: 8 }}
                          disabled={busyId === selected.id}
                          onClick={() => importCsvJobs(selected)}
                        >
                          Import Jobs
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'campaigns' ? <Campaigns campaigns={campaigns} openJobs={openJobs} system={system} names={profileMap} /> : null}

      {tab === 'orders' ? (
        <div className="panel-box">
          <h3>All orders</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Plan</th>
                  <th>Amount</th>
                  <th>Paid by</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const p = profileMap.get(o.user_id);
                  return (
                    <tr key={o.id}>
                      <td data-label="Order"><code>{o.id.slice(0, 8)}</code></td>
                      <td data-label="Customer">{p?.email || o.user_id.slice(0, 8)}</td>
                      <td data-label="Plan">{planMap[o.plan_slug]?.shortName || o.plan_slug}</td>
                      <td data-label="Amount">{formatInr(o.amount_inr)}</td>
                      <td data-label="Paid by">{o.payment_provider}</td>
                      <td data-label="Status"><span className={`status-pill ${PAY[o.status].tone}`}>{PAY[o.status].text}</span>
                        {isTrialOrder(o) ? <span style={{ marginLeft: 12 }}>Test, not counted</span> : o.status === 'paid' ? (
                          <button
                            type="button"
                            className="pt-link"
                            style={{ marginLeft: 12 }}
                            disabled={busyId === o.id}
                            onClick={() => closeOrder(o.id, 'refund')}
                          >
                            Mark refunded
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
