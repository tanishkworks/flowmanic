'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { formatInr, planMap } from '@/config/brand';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = ['.pdf', '.doc', '.docx'];

function validateResumeFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
    return 'Please upload a PDF, DOC, or DOCX resume file.';
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'File is too large. Maximum allowed size is 5 MB.';
  }
  return null;
}

export default function AuditClient() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('Fresher (0 yrs)');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const configured = isSupabaseConfigured();

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUserId(data.user.id);
        supabase
          .from('profiles')
          .select('full_name, whatsapp_number, experience_level')
          .eq('id', data.user.id)
          .maybeSingle()
          .then(({ data: profile }) => {
            if (profile?.full_name) setFullName(profile.full_name);
            if (profile?.whatsapp_number) setWhatsapp(profile.whatsapp_number);
            if (profile?.experience_level) setExperienceLevel(profile.experience_level);
          });
      }
    });
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!file) {
      setError('Please upload your current resume PDF or DOCX.');
      return;
    }
    const fileErr = validateResumeFile(file);
    if (fileErr) {
      setError(fileErr);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setError('Resume checks are not open yet. Please check back soon.');
      return;
    }

    if (!userId) {
      router.push('/signup?next=/audit');
      return;
    }

    setLoading(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${userId}/uploads/${Date.now()}_${safeName}`;

      const { error: uploadErr } = await supabase.storage.from('resumes').upload(path, file, {
        upsert: false,
        contentType: file.type || 'application/pdf',
      });

      if (uploadErr) {
        setError(`Upload failed: ${uploadErr.message}`);
        return;
      }

      await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim() || null,
          whatsapp_number: whatsapp.trim() || null,
          target_roles: targetRole
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          experience_level: experienceLevel,
          current_resume_path: path,
        })
        .eq('id', userId);

      const res = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          whatsapp_number: whatsapp,
          target_role: targetRole,
          experience_level: experienceLevel,
          notes,
          resume_path: path,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Could not submit your resume. Please try again.');
        return;
      }

      setSubmitted(true);
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="form-success">
        <h2>We have your resume</h2>
        <p style={{ fontSize: 18, color: 'var(--body)', marginBottom: 24, maxWidth: '58ch' }}>
          Your one-page report will be in your dashboard within 24 hours. It has your score, the three biggest problems
          and one rewritten bullet point.
        </p>
        <div className="btn-row">
          <Link className="btn btn-black" href="/dashboard">
            Open my dashboard
          </Link>
          <Link className="btn btn-ghost" href="/checkout/resume_remake">
            Get the full rewrite, {formatInr(planMap.resume_remake.priceInr)}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="checkout-grid">
      <div className="panel-box">
        <h3>Send us your resume</h3>

        {!configured ? (
          <div className="notice-box is-blue">
            Resume checks are not open yet. Please check back soon.
          </div>
        ) : null}

        {!userId && configured ? (
          <div className="notice-box is-blue">
            You need a free account first, so your report stays private to you.{' '}
            <Link href="/login?next=/audit" style={{ fontWeight: 700, textDecoration: 'underline' }}>
              Sign in
            </Link>{' '}
            or{' '}
            <Link href="/signup?next=/audit" style={{ fontWeight: 700, textDecoration: 'underline' }}>
              create account
            </Link>
            .
          </div>
        ) : null}

        {error ? <div className="notice-box is-err">{error}</div> : null}

        <form className="form" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="audit-name">Full name</label>
            <input
              id="audit-name"
              type="text"
              required
              placeholder="Aarav Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="audit-wa">WhatsApp number</label>
            <input
              id="audit-wa"
              type="tel"
              required
              placeholder="+91 98765 43210"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="audit-role">Role you want</label>
            <input
              id="audit-role"
              type="text"
              required
              placeholder="Software Engineer, Data Analyst..."
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="audit-exp">Experience</label>
            <select
              id="audit-exp"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
            >
              <option>Fresher (0 yrs)</option>
              <option>0–1 year</option>
              <option>1–2 years</option>
              <option>2+ years</option>
            </select>
          </div>

          <div className="field full">
            <label htmlFor="audit-file">
              Your resume <em>(PDF or Word, up to 5 MB)</em>
            </label>
            <div className="file-drop">
              <input
                id="audit-file"
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <small style={{ color: 'var(--muted)' }}>
                {file ? `Selected: ${file.name} (${Math.round(file.size / 1024)} KB)` : 'Only you and our team can open it.'}
              </small>
            </div>
          </div>

          <div className="field full">
            <label htmlFor="audit-notes">
              Notes <em>(optional)</em>
            </label>
            <textarea
              id="audit-notes"
              placeholder="Companies, cities or roles you are aiming for"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="field full">
            <button type="submit" className="btn btn-black btn-lg" disabled={loading}>
              {loading ? 'Sending your resume...' : userId ? 'Check my resume' : 'Create an account and continue'}
            </button>
          </div>
        </form>
      </div>

      <aside className="panel-box" style={{ borderColor: 'var(--blue)', borderWidth: 2 }}>
        <h3>What you get</h3>
        <ul className="features" style={{ marginTop: 12 }}>
          <li>The exact text hiring software reads from your resume</li>
          <li>The three biggest problems we found</li>
          <li>One of your bullet points, rewritten</li>
          <li>A one-page PDF in your dashboard</li>
          <li>No payment details needed</li>
        </ul>
        <div style={{ marginTop: 28, paddingTop: 20, borderTop: '1px dashed var(--dash)' }}>
          <p style={{ fontSize: 15, color: 'var(--body)', marginBottom: 14 }}>
            Already know it needs a full rewrite?
          </p>
          <Link className="btn btn-ghost" href="/checkout/resume_remake" style={{ width: '100%' }}>
            Get the rewrite, {formatInr(planMap.resume_remake.priceInr)}
          </Link>
        </div>
      </aside>
    </div>
  );
}
