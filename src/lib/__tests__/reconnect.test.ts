import { describe, expect, it } from 'vitest';
import { ApiError } from '../api-client';
import {
  needsReconnecting,
  RECONNECT_SEND_MESSAGE,
  sendErrorMessage,
  splitFailedAccounts,
} from '../reconnect';

describe('reconnect', () => {
  it('flags only disconnected accounts', () => {
    expect(needsReconnecting({ status: 'disconnected' })).toBe(true);
    expect(needsReconnecting({ status: 'connected' })).toBe(false);
    expect(needsReconnecting(null)).toBe(false);
  });

  it('turns a reconnect_required refusal into the reconnect message on a connected account', () => {
    const error = new ApiError({ message: 'raw', status: 409, code: 'reconnect_required' });
    expect(sendErrorMessage({ error, account: { status: 'connected' }, fallback: 'x' })).toBe(
      RECONNECT_SEND_MESSAGE,
    );
  });

  it('turns any 4xx from a disconnected account into the reconnect message', () => {
    const error = new ApiError({ message: 'HTTP 401', status: 401, code: 'platform_api_error' });
    expect(sendErrorMessage({ error, account: { status: 'disconnected' }, fallback: 'x' })).toBe(
      RECONNECT_SEND_MESSAGE,
    );
  });

  it('keeps the API message for other refusals and the fallback for non-API errors', () => {
    const error = new ApiError({ message: 'Too long', status: 400, code: 'invalid_field_value' });
    expect(sendErrorMessage({ error, account: { status: 'connected' }, fallback: 'x' })).toBe(
      'Too long',
    );
    const serverError = new ApiError({ message: 'Boom', status: 502 });
    expect(
      sendErrorMessage({ error: serverError, account: { status: 'disconnected' }, fallback: 'x' }),
    ).toBe('Boom');
    expect(sendErrorMessage({ error: new Error('net'), account: null, fallback: 'x' })).toBe('x');
  });

  it('splits auth-expired accounts from other list failures', () => {
    expect(
      splitFailedAccounts([
        { accountId: 'a1', accountUsername: 'expired', code: 'AUTH_EXPIRED' },
        { accountId: 'a2', accountUsername: 'flaky', code: 'PLATFORM_ERROR' },
        { accountId: 'a3' },
      ]),
    ).toEqual({ reconnect: ['expired'], failed: ['flaky', 'a3'] });
  });
});
