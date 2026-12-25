'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { post } from '@/components/portal/shared';

export interface Said {
  text: string;
  bad?: boolean;
}

/** Sends one change for one job, says how it went, and then reloads the page's data. */
export function useSave(jobId: string) {
  const router = useRouter();
  const running = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  async function run<T>(work: () => Promise<T>, done: (out: T) => Said): Promise<T | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setSaid(null);
    try {
      const out = await work();
      setSaid(done(out));
      // The id goes into the address first, so the same customer stays open when the queue changes
      if (here.current) {
        if (new URLSearchParams(window.location.search).has('id')) router.refresh();
        else router.replace(`/admin/rewrites?id=${jobId}`, { scroll: false });
      }
      return out;
    } catch (e) {
      setSaid({ text: (e instanceof Error && e.message) || 'That did not work. Please try again.', bad: true });
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const send = async <T extends object>(route: string, body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await post<T>(`/api/admin/fulfillments/${route}`, { id: jobId, ...body });
    if (error || !data) throw new Error(error || 'That did not work. Please try again.');
    return data;
  };

  return { busy, said, run, send, clear: () => setSaid(null) };
}

/** Always in the page, so a screen reader hears the text when it changes. */
export function Result({ said }: { said: Said | null }) {
  return <div role="status">{said ? <div className={said.bad ? 'notice-box is-err' : 'notice-box'}>{said.text}</div> : null}</div>;
}
