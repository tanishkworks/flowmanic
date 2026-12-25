import { brand } from '@/config/brand';

/** What to tell a customer whose upload was refused. The limit itself is in the database, see migration 004. */
export const uploadProblem = (message: string): string =>
  /row-level security/i.test(message)
    ? `This file was not accepted. You can upload 10 files a day and 40 in all. If you uploaded fewer, sign in again and retry. Or email the file to ${brand.supportEmail}.`
    : 'The upload did not finish. Check your connection and try again.';
