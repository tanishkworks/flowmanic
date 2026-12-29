import type { FileKind, Group } from '@/lib/admin/rewrites';
import type { FulfillmentStatus, PlanSlug } from '@/lib/supabase/types';

export interface QueueItem {
  id: string;
  name: string;
  plan: string;
  role: string;
  status: FulfillmentStatus;
  group: Group;
  /** Hours until the promise runs out. Null when nothing is owed. */
  left: number | null;
  /** Paid, but the customer has not sent a resume yet. */
  noResume: boolean;
  /** Set when the order is no longer paid, so there is nothing to do. */
  unpaid: 'Refunded' | 'Not paid' | null;
  trial: boolean;
}

export interface Job {
  id: string;
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  plan: PlanSlug;
  status: FulfillmentStatus;
  group: Group;
  left: number | null;
  since: string;
  /** Paid, but the customer has not sent a resume yet. */
  noResume: boolean;
  /** Set when the order is no longer paid, so there is nothing to do. */
  unpaid: 'Refunded' | 'Not paid' | null;
  facts: [string, string][];
  notes: string | null;
  flaws: string[];
  bullet: string;
  linkedin: { headline: string; about: string };
  has: Record<FileKind, boolean>;
  readable: boolean;
  version: string;
  applied: number;
  sheet: string;
}
