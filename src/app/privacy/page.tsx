import type { Metadata } from 'next';
import { brand } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/privacy' },
  title: 'Privacy policy',
  description: `What ${brand.name} stores about you, who processes it, what the Gmail permission allows, and how to delete your data.`,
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
            Last updated: 24 December 2026. This page explains what {brand.name} ({brand.domain}) stores, why, and who
            else handles it. Questions go to {mail}.
          </p>

          <h2>1. What we store</h2>
          <ul style={list}>
            <li>Your account: name, email address, WhatsApp number and login details.</li>
            <li>Your resume files, the text read from them, and the versions we write for you.</li>
            <li>
              Your job preferences and answers: roles, cities, experience, companies to leave out, notice period, current
              and expected pay, and profile links, if you give them.
            </li>
            <li>The jobs matched to you, the emails sent for you, and what came of each one.</li>
            <li>Replies from employers: sender, subject, text and the names of attached files.</li>
            <li>
              Orders and payment references, and the payment details Razorpay sends us, such as your payment method, email
              and phone number. We never see your full card number, card PIN or UPI PIN.
            </li>
            <li>If you connect Gmail: your Gmail address and the permission to send, which is stored encrypted.</li>
          </ul>

          <h2>2. What we use it for</h2>
          <p>
            To check and rewrite your resume, find jobs, write and send your applications, show you the results, take
            payment and answer your questions. We do not sell your data or use it for advertising.
          </p>

          <h2 id="google">3. Your Gmail permission</h2>
          <p>
            We ask Google for your email address and one Gmail permission: to send email on your behalf. It does not let us
            read, search, change or delete anything in your mailbox. We use it only to send the job applications in your
            plan, with the resume you approved.
          </p>
          <p>
            Google gives us a token for this. We encrypt it before storing it, and it never reaches your browser. No one
            uses your Google data for advertising or to train AI models.
          </p>
          <p>
            The use of information received from Google Workspace scopes will adhere to the{' '}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
              Google User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
          <p>
            To end the permission, press Disconnect Gmail in your dashboard. We then delete the token and ask Google to
            cancel it. You can also remove {brand.name} in your{' '}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">
              Google account settings
            </a>
            . Emails already sent stay in your Sent folder and with the people who received them.
          </p>

          <h2>4. AI</h2>
          <p>
            If you order a rewrite or a matched jobs plan, we send the text of your resume, your preferences and answers, and the text of job posts to Anthropic, whose AI helps us rewrite your resume, compares jobs with your profile and drafts answers. The free resume check runs in your own browser and does not upload your file. It is told to use only what you gave us.
            It does not receive your Gmail token.
          </p>

          <h2>5. Replies from employers</h2>
          <p>
            Applications carry a reply address at {brand.name}, one per application. Emails sent to it are received by
            Resend, saved in your dashboard and forwarded to your account email with their attachments, unless a file is
            too large or of a blocked type. Our team can open these replies when you need help or something goes wrong.
          </p>

          <h2>6. Who else handles your data</h2>
          <ul style={list}>
            <li>Employers receive the applications sent for you, with your resume and contact details.</li>
            <li>Supabase stores accounts, the database and files.</li>
            <li>Google sends your applications through your Gmail.</li>
            <li>Anthropic provides the AI described above.</li>
            <li>Resend receives and forwards replies, and sends alerts to our team.</li>
            <li>Razorpay handles payments when checkout offers it.</li>
            <li>Our hosting company runs this website and counts visits.</li>
          </ul>
          <p>
            Our team&rsquo;s alert messages about new orders may also pass through a chat app such as Slack or Telegram.
            Some of these companies process data outside India. We may also share data when the law requires it.
          </p>

          <h2>7. How it is protected</h2>
          <p>
            Files are in private storage and open only through links that expire. Each customer can see only their own
            records. Our team can see customer data to do the work. We use cookies to keep you signed in.
          </p>

          <h2>8. Seeing, correcting and deleting your data</h2>
          <p>
            You can change your preferences and resume in your dashboard. To get a copy of your data, correct it, or
            delete your account and files, write to {mail} from your account email. We keep your data until you ask us to
            delete it. We may have to keep payment records longer for tax and accounting.
          </p>

          <h2 id="employers">9. If you are an employer</h2>
          <p>
            We keep the job post, the application address it gave, and your replies to a candidate. To stop receiving
            applications sent through {brand.name}, reply to one and say so, or write to {mail} with the address to block.
            We keep a blocked address on a list so that no customer&rsquo;s application goes to it again.
          </p>

          <h2>10. Changes</h2>
          <p>
            When we change this policy we update the date at the top. If we want to use your Google data in a new way, we
            will ask you first.
          </p>
        </div>
      </div>
    </div>
  );
}
