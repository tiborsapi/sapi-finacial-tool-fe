/** Calls to the local backend's import API. Only reviewed rows are ever sent. */
import { request } from '../recordApi';
import type { Direction } from './parse';

export interface ImportContext {
  /** Remembered choices { key: bank category id }. */
  learned: Record<string, string>;
  deposit_ledger: Record<string, { amount_cents: number; opened_on: string | null; closed: boolean }>;
}

export type MatchKind = 'ref' | 'same' | 'renamed' | 'manual';
export interface DuplicateMatch {
  kind: MatchKind;
  record_id: string;
}

export interface ImportRowPayload {
  direction: Direction;
  received_on: string;
  amount_cents: number;
  name: string;
  note: string | null;
  bank_category: string;
  bank_ref: string | null;
}

export interface ImportPayload {
  file_name: string;
  period_from: string | null;
  period_to: string | null;
  rows_read: number;
  left_out: number;
  already_present: number;
  days_checked: number;
  days_mismatched: number;
  rows: ImportRowPayload[];
  learned: { key: string; direction: Direction; bank_category: string }[];
  deposits: { account: string; kind: 'open' | 'close' | 'cancel' | 'principal'; amount_cents: number | null; date: string | null }[];
  renames: { record_id: string; direction: Direction; name: string }[];
}

export interface ImportBatch {
  id: string;
  file_name: string;
  imported_at: string;
  period_from: string | null;
  period_to: string | null;
  rows_read: number;
  imported: number;
  left_out: number;
  already_present: number;
  total_in_cents: number;
  total_out_cents: number;
  days_checked: number;
  days_mismatched: number;
  category_totals: Record<string, number>;
  reverted_at: string | null;
  revert_deadline: string;
  can_revert: boolean;
}

export const getContext = () => request<ImportContext>('/api/imports/context');

export const findDuplicates = (rows: { direction: Direction; received_on: string; amount_cents: number; name: string; bank_ref: string | null }[]) =>
  request<{ matches: (DuplicateMatch | null)[] }>('/api/imports/duplicates', { method: 'POST', body: JSON.stringify({ rows }) });

export const createImport = (payload: ImportPayload) =>
  request<ImportBatch>('/api/imports', { method: 'POST', body: JSON.stringify(payload) });

export const listImports = () => request<ImportBatch[]>('/api/imports');

export const revertImport = (id: string) =>
  request<ImportBatch>(`/api/imports/${id}/revert`, { method: 'POST', body: JSON.stringify({ confirm: 'REVERT' }) });

export const deleteImport = (id: string) => request<void>(`/api/imports/${id}`, { method: 'DELETE' });

export const recategorize = (apiPath: string, id: string, bankCategory: string, learnedKey: string) =>
  request<{ updated: number; category: string; bank_category: string }>(
    `/api/bank-entries/${apiPath.replace('/api/', '')}/${id}/category`,
    { method: 'PATCH', body: JSON.stringify({ bank_category: bankCategory, learned_key: learnedKey }) },
  );
