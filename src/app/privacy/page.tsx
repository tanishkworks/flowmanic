import type { Metadata } from 'next';
import { applicationsOpen, brand } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/privacy' },
  title: 'Privacy policy',
  description: `What ${brand.name} stores about you, who processes it, and how to delete your data.`,
};

const list = { listStyle: 'disc', paddingLeft: 22, display: 'grid', gap: 10 } as const;

export default function PrivacyPage() {
  const mail = <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>;
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 36, maxWidth: 'none' }}>
          Privacy policy
        </h1>
        <div className="prose-block">
          <p>
            Last updated: 29 December 2026. This page explains what {brand.name} ({brand.domain}) stores, why, and who
            else handles it. Questions go to {mail}.
          </p>

          <h2>1. What we store</h2>
          <ul style={list}>
            <li>Your account: name, email address, WhatsApp number and login details.</li>
            <li>If you use Continue with Google: your name, email address and profile picture from Google. We cannot see your Google password, Gmail or files.</li>
            <li>Your resume files, the text read from them, and the versions we write for you.</li>
            <li>
              What you tell us about the job you want: role, cities, experience, and other answers such as notice period, pay or profile links, if
              you give them.
            </li>
            <li>
              Orders and payment references. You pay by UPI: we keep the payment reference and any screenshot you send.
              We never see your full card number, card PIN or UPI PIN.
            </li>
            <li>
              If you sign in to see your full resume check: your score, the date, and whether you said we may contact you. The resume
              you check is not sent to us. While you sign in it waits in your own browser&rsquo;s storage. It is deleted from there when your
              result opens, or the next time the check page is opened after an hour.
            </li>
            <li>Daily totals of visits, resume checks and button presses. They are numbers only and do not say who you are.</li>
          </ul>

          <h2>2. What we use it for</h2>
          <p>
            To rewrite your resume, take payment and answer your
            questions. We do not sell your data.
          </p>
          <p>
            We write to you about jobs, resume help and offers only if you ticked the box that allows it. The box is optional. To stop,
            untick it under your resume check result, or write to {mail}. We still send messages about your account and orders.
          </p>

          <h2>3. AI</h2>
          <p>
            If you order a rewrite, we send the text of your resume and your answers to Anthropic, whose AI helps us rewrite
            it. The AI is told to use only what you gave us. The free resume check runs in your own browser and does not
            upload your file.
          </p>

          <h2>4. Employers</h2>
          <p>
            {applicationsOpen
              ? 'We send your resume, contact details and form answers to an employer only when you have allowed us to apply for you in your dashboard. Your dashboard lists each application. If you take the permission back, we stop at once. Without it, we send nothing to employers.'
              : 'We do not send your resume or details to employers.'}
          </p>

          <h2>5. Who else handles your data</h2>
          <ul style={list}>
            <li>Supabase stores accounts, the database and files.</li>
            <li>Anthropic provides the AI described above.</li>
            <li>Resend delivers our emails to you, such as sign-up links and order updates, and alerts to our team.</li>
            <li>Our hosting company runs this website and counts visits.</li>
          </ul>
          <p>
            Our team&rsquo;s alert messages about new orders may also pass through a chat app such as Slack or Telegram.
            Some of these companies process data outside India. We may also share data when the law requires it.
          </p>

          <h2>6. How it is protected</h2>
          <p>
            Files are in private storage and open only through links that expire. Each customer can see only their own
            records. Our team can see customer data to do the work. We use cookies to keep you signed in.
          </p>

          <h2>7. Seeing, correcting and deleting your data</h2>
          <p>
            You can change your preferences and resume in your dashboard. To get a copy of your data, correct it, or
            delete your account and files, write to {mail} from your account email. We keep your data until you ask us to
            delete it. Deleted data stays in our private nightly backups for up to 14 more days. We may have to keep payment records longer for tax and accounting.
          </p>

          <h2>8. Changes</h2>
          <p>
            When we change this policy we update the date at the top. We plan to offer a list of open jobs that fit your resume. It is not open. If it
            opens, we will first say here what it stores.
          </p>
        </div>
      </div>
    </div>
  );
}
