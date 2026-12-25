import type { Metadata } from 'next';
import { Suspense } from 'react';
import AuthForm from '@/components/AuthForm';

export const metadata: Metadata = { title: 'Set New Password', robots: { index: false } };

export default function UpdatePasswordPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <Suspense fallback={<div className="auth-wrap" style={{ minHeight: 640 }}>Loading...</div>}>
          <AuthForm mode="update" />
        </Suspense>
      </div>
    </div>
  );
}
