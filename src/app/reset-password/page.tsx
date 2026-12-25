import type { Metadata } from 'next';
import { Suspense } from 'react';
import AuthForm from '@/components/AuthForm';

export const metadata: Metadata = { robots: { index: false }, title: 'Reset Password' };

export default function ResetPasswordPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <Suspense fallback={<div className="auth-wrap" style={{ minHeight: 640 }}>Loading...</div>}>
          <AuthForm mode="reset" />
        </Suspense>
      </div>
    </div>
  );
}
