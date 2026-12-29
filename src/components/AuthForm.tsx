'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import GoogleButton from '@/components/GoogleButton';
import { googleClientId, googleSignIn } from '@/config/siteMode';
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

  // Someone who came here from a resume check wants their result, so ask for as little as possible
  const fromCheck = nextPath === '/resume-check';
  const configured = isSupabaseConfigured();

  // ?google=1 shows the button for a try before it is switched on for everyone
  const google = Boolean(googleClientId) && (mode === 'login' || mode === 'signup') && (googleSignIn || searchParams.get('google') === '1');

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
        setMessage('Check your email and press the link to confirm it. It comes from Flowmanic and may be in spam. Open it on this same device. Already have an account with this email? Sign in instead.');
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
    fromCheck && (mode === 'login' || mode === 'signup')
      ? 'It is free. Your full resume result opens right after this.'
      : mode === 'login'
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

      {configured && google ? <GoogleButton next={nextPath} onError={setError} /> : null}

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
              <label htmlFor="auth-wa">WhatsApp number{fromCheck ? ' (optional)' : ''}</label>
              <input
                id="auth-wa"
                type="tel"
                required={!fromCheck}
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
              minLength={mode === 'login' ? undefined : 8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder={mode === 'login' ? undefined : 'At least 8 characters'}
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
