import { ApiError } from './api-client';
import type { Account } from './types';

const RECONNECT_ERROR_CODES = new Set(['reconnect_required', 'account_disconnected', 'auth_expired']);

export const RECONNECT_SEND_MESSAGE =
  'This account needs reconnecting in Zernio before you can send from it.';

export interface FailedAccount {
  accountId?: string;
  accountUsername?: string;
  error?: string;
  code?: string;
}

export function needsReconnecting(account: Pick<Account, 'status'> | null | undefined): boolean {
  return account?.status === 'disconnected';
}

function isReconnectCode(code: string | undefined): boolean {
  return RECONNECT_ERROR_CODES.has((code ?? '').toLowerCase());
}

export function sendErrorMessage({
  error,
  account,
  fallback,
}: {
  error: unknown;
  account: Pick<Account, 'status'> | null;
  fallback: string;
}): string {
  if (!(error instanceof ApiError)) return fallback;
  const refusedClientSide = error.status >= 400 && error.status < 500;
  if (isReconnectCode(error.code) || (needsReconnecting(account) && refusedClientSide)) {
    return RECONNECT_SEND_MESSAGE;
  }
  return error.message;
}

export function splitFailedAccounts(failed: FailedAccount[]): {
  reconnect: string[];
  failed: string[];
} {
  const label = (f: FailedAccount) => f.accountUsername || f.accountId || f.error || 'unknown';
  return {
    reconnect: failed.filter((f) => isReconnectCode(f.code)).map(label),
    failed: failed.filter((f) => !isReconnectCode(f.code)).map(label),
  };
}
