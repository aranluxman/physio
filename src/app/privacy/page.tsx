import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CONTACT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy | My First Physio' };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-[42rem] px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top,0px))]">
      <Link href="/" className="btn-ghost -ml-4">Back to the app</Link>
      <h1 className="page-title mt-3">Privacy</h1>
      <p className="mt-2 text-[16px] leading-relaxed text-muted">
        What My First Physio keeps about you, who sees it, and how to get rid of it.
      </p>

      <Part title="What we keep">
        <p>Your email address and first name. Whether you are 13 to 17 or 18 and over (not your exact age).</p>
        <p>
          What you tell us about yourself: male or female, what&rsquo;s injured, your goals, and your physio&rsquo;s name
          and email if you add them.
        </p>
        <p>
          What you log: routines, sessions, pain levels, notes, appointments and coach chats. This is health
          information, and we treat it as private.
        </p>
        <p>If you turn on reminders: an address for that device and your time zone.</p>
      </Part>

      <Part title="Who sees it">
        <p>
          Other people using the app can&rsquo;t see any of it. Your physio only sees a report when you send it to them
          yourself.
        </p>
        <p>We don&rsquo;t sell your information or show ads.</p>
        <p>
          The people who run the app can reach the database to fix problems. The app runs on Supabase (database and
          sign-in) and Cloudflare (website). If you sign in with Google, Google knows you did.
        </p>
      </Part>

      <Part title="The AI features">
        <p>
          They are off until you turn them on. When you use one, the photo or message you send goes to OpenAI, along
          with your onboarding answers, routines, physio notes and recent history. We don&rsquo;t send your name, your
          email or your physio&rsquo;s contact details, unless they are in what you type or photograph.
        </p>
        <p>We don&rsquo;t store your photos. OpenAI&rsquo;s own terms cover how long it holds what it receives.</p>
        <p>You can turn AI off any time in Settings.</p>
      </Part>

      <Part title="Getting your data out, or deleted">
        <p>Export downloads everything as a file, from the History page.</p>
        <p>
          Delete my data, in Settings, removes everything you logged from the live app straight away. Backups can hold a
          copy for a short time after.
        </p>
      </Part>

      <Part title="Age">
        <p>You need to be 13 or older. If you are under 18, check with a parent or guardian before you use it.</p>
      </Part>

      <Part title="This is not medical care">
        <p>
          My First Physio helps you follow a plan your physiotherapist gave you. It doesn&rsquo;t diagnose or treat
          anything. If something feels wrong, stop and talk to your physio or doctor. In an emergency, call 911.
        </p>
      </Part>

      {CONTACT_EMAIL && (
        <Part title="Questions">
          <p>
            Email{' '}
            <a className="font-medium text-accent underline underline-offset-2" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </Part>
      )}
    </main>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="section-title">{title}</h2>
      <div className="mt-2 space-y-2.5 text-[16px] leading-relaxed text-muted">{children}</div>
    </section>
  );
}
