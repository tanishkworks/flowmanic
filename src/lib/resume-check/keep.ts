/**
 * Holds the chosen resume in this browser's own storage while the person signs in, because Google and the confirmation
 * email both leave the page. Nothing is sent anywhere. It is deleted when it is read, and ignored after an hour.
 */
export interface Kept {
  name: string;
  bytes: ArrayBuffer;
  /** The answer to "may we contact you?", given before signing in */
  contact: boolean;
  at: number;
}
const HOUR = 3_600_000;

function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('flowmanic', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('resume');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('resume', mode);
      const req = work(tx.objectStore('resume'));
      tx.oncomplete = () => {
        open.result.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        open.result.close();
        reject(tx.error);
      };
    };
  });
}

/** False when the browser refuses, for example in some private windows. The person then picks the file again. */
export const keepResume = (k: Omit<Kept, 'at'>): Promise<boolean> =>
  Promise.resolve()
    .then(() => store('readwrite', (s) => s.put({ ...k, at: Date.now() }, 'last')))
    .then(() => true, () => false);

/** Reads and deletes it. With `onlyOld`, a file left less than an hour ago stays, because its owner may still be signing in. */
export async function takeResume(onlyOld = false): Promise<Kept | null> {
  try {
    const kept = (await store('readonly', (s) => s.get('last'))) as Kept | undefined;
    if (!kept) return null;
    const fresh = Date.now() - kept.at < HOUR;
    if (fresh && onlyOld) return null;
    await store('readwrite', (s) => s.clear());
    return fresh ? kept : null;
  } catch {
    return null;
  }
}
