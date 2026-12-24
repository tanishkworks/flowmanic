'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';

export interface Note {
  text: string;
  bad?: boolean;
  undo?: () => void;
}

export interface PortalTools {
  /** The action that is running now, so its buttons can be switched off. */
  busy: string | null;
  note: Note | null;
  say: (text: string, opts?: Omit<Note, 'text'>) => void;
  clear: () => void;
  /** Runs one change, says how it went and reloads the numbers. */
  act: (
    key: string,
    work: () => Promise<{ error: string | null }>,
    done: string,
    opts?: { undo?: () => void; quiet?: boolean },
  ) => Promise<boolean>;
}

export function usePortalTools(): PortalTools {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef(false);

  const say = useCallback((text: string, opts: Omit<Note, 'text'> = {}) => {
    clearTimeout(timer.current);
    setNote({ text, ...opts });
    // Errors stay until closed. A message with Undo stays longer.
    if (!opts.bad) timer.current = setTimeout(() => setNote(null), opts.undo ? 12_000 : 6000);
  }, []);

  const act: PortalTools['act'] = useCallback(
    async (key, work, done, opts = {}) => {
      if (running.current) return false;
      running.current = true;
      setBusy(key);
      const { error } = await work();
      running.current = false;
      if (error) {
        setBusy(null);
        // quiet: the form shows the problem itself, next to the field
        if (!opts.quiet) say(error, { bad: true });
        return false;
      }
      say(done, { undo: opts.undo });
      startRefresh(() => {
        router.refresh();
        setBusy(null);
      });
      return true;
    },
    [router, say],
  );

  return { busy: busy ?? (refreshing ? 'refresh' : null), note, say, clear: () => setNote(null), act };
}
