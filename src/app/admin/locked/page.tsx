import type { Metadata } from 'next';
import Link from 'next/link';
import '../../portal.css';

export const metadata: Metadata = { title: 'Not available', robots: { index: false, follow: false } };

export default async function LockedPage({ searchParams }: { searchParams: Promise<{ why?: string }> }) {
  const database = (await searchParams).why === 'database';
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 16 }}>
          {database ? 'The database is not connected' : 'This page is not for this account'}
        </h1>
        <p className="lead" style={{ marginBottom: 28 }}>
          {database
            ? 'The dashboard needs the Supabase settings of the site. The steps are in the README of the project.'
            : 'The dashboard opens only for the owner. If that is you, sign out in your dashboard, then sign in with the owner email.'}
        </p>
        <Link className="btn btn-black" href="/dashboard">
          Go to my dashboard
        </Link>
      </div>
    </div>
  );
}
