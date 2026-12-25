'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { googleSignIn } from '@/config/siteMode';
import { safeNextPath } from '@/lib/safe-path';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface AuthFormProps {
  mode: 'login' | 'signup' | 'reset' | 'update';
}

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get('next'));

  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    searchParams.get('error') === 'link' ? 'If you just confirmed your email, it worked: sign in below. If you wanted a new password, open the link in the same browser you asked from, or ask for a new one.'
      : searchParams.get('error') === 'google' ? 'Google sign-in did not finish. Try again, or use your email and password.' : '',
  );
  const [message, setMessage] = useState('');

  const configured = isSupabaseConfigured();

  // ?google=1 shows the button for a try before it is switched on for everyone
  const google = (mode === 'login' || mode === 'signup') && (googleSignIn || searchParams.get('google') === '1');

  async function withGoogle() {
    const supabase = createClient();
    if (!supabase) return;
    setError('');
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`, queryParams: { prompt: 'select_account' } },
    });
    if (err) {
      setError('Google sign-in did not open. Use your email and password instead.');
      setLoading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');

    const supabase = createClient();
    if (!supabase) {
      setError('Accounts are not open yet. Please check back soon.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) {
          setError(err.message);
          return;
        }
        router.push(nextPath);
        router.refresh();
      } else if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              whatsapp_number: whatsapp.trim(),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });
        if (err) {
          setError(err.message);
          return;
        }
        if (data.session) {
          router.push(nextPath);
          router.refresh();
          return;
        }
        setMessage('Check your email and press the link to confirm it. It comes from Flowmanic and may be in spam. Already have an account with this email? Sign in instead.');
      } else if (mode === 'update') {
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) {
          setError(
            /session/i.test(err.message) ? 'Your reset link has expired. Ask for a new one below.' : err.message,
          );
          return;
        }
        router.push('/dashboard');
        router.refresh();
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/update-password`,
        });
        if (err) {
          setError(err.message);
          return;
        }
        setMessage('Password reset link sent. Check your inbox.');
      }
    } finally {
      setLoading(false);
    }
  }

  const title =
    mode === 'login'
      ? 'Sign in'
      : mode === 'signup'
        ? 'Create account'
        : mode === 'update'
          ? 'Set New Password'
          : 'Reset your password';
  const subtitle =
    mode === 'login'
      ? 'See your resume report, your files and your orders.'
      : mode === 'signup'
        ? 'You need an account so your resume and report stay private to you.'
        : mode === 'update'
          ? 'Choose a new password for your account.'
          : 'Enter your account email and we will send you a password reset link.';

  return (
    <div className="auth-wrap">
      <h1 className="auth-title">{title}</h1>
      {configured ? <p className="auth-sub">{subtitle}</p> : null}

      {!configured ? (
        <div className="notice-box is-blue">
          Accounts are not open yet. The free resume check works without one.
        </div>
      ) : null}

      {error ? <div className="notice-box is-err">{error}</div> : null}
      {message ? <div className="notice-box is-blue">{message}</div> : null}

      {configured && google ? (
        <div className="auth-google">
          <button type="button" className="btn btn-ghost btn-lg" disabled={loading} onClick={withGoogle}>
            <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Continue with Google
          </button>
          <p>or use your email</p>
        </div>
      ) : null}

      {configured ? (
      <form className="form" onSubmit={onSubmit}>
        {mode === 'signup' ? (
          <>
            <div className="field full">
              <label htmlFor="auth-name">Full name</label>
              <input
                id="auth-name"
                type="text"
                required
                placeholder="Aarav Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="field full">
              <label htmlFor="auth-wa">WhatsApp number</label>
              <input
                id="auth-wa"
                type="tel"
                required
                placeholder="+91 98765 43210"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
            </div>
          </>
        ) : null}

        {mode !== 'update' ? (
        <div className="field full">
          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        ) : null}

        {mode !== 'reset' ? (
          <div className="field full">
            <label htmlFor="auth-password">{mode === 'update' ? 'New password' : 'Password'}</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        ) : null}

        <div className="field full" style={{ marginTop: 8 }}>
          <button type="submit" className="btn btn-black btn-lg" disabled={loading} style={{ width: '100%' }}>
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : mode === 'update'
                    ? 'Save new password'
                    : 'Send reset link'}
          </button>
        </div>
      </form>
      ) : null}

      <div className="auth-links">
        {!configured ? (
          <Link href="/resume-check">Check my resume free</Link>
        ) : mode === 'login' ? (
          <>
            <Link href={`/signup?next=${encodeURIComponent(nextPath)}`}>Need an account? Sign up</Link>
            <Link href="/reset-password">Forgot password?</Link>
          </>
        ) : mode === 'signup' ? (
          <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>Already have an account? Sign in</Link>
        ) : mode === 'update' ? (
          <Link href="/reset-password">Send me a new link</Link>
        ) : (
          <Link href="/login">Back to sign in</Link>
        )}
      </div>
    </div>
  );
}
