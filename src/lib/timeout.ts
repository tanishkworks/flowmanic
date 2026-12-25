/** Gives up on work that takes too long. The work itself may still finish, so use it only where a repeat does no harm. */
export function within<T>(ms: number, what: string, work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not answer in ${ms / 1000} seconds`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** fetch for the Supabase clients on the server: a stuck database gives an error in seconds. Files get longer. */
export const databaseFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const seconds = url.includes('/storage/v1/') ? 30 : 8;
  const limit = AbortSignal.timeout(seconds * 1000);
  try {
    return await fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
  } catch (e) {
    // Supabase tries a timeout three more times but not an AbortError, and nobody waits that long
    if (limit.aborted) throw new DOMException(`no answer in ${seconds} seconds`, 'AbortError');
    throw e;
  }
};
