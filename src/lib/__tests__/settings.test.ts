import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMessageAccounts, readSettings, serializeSettingsCookie } from '../server/settings';

function page(data: unknown[]): Response {
  return Response.json({ data, pagination: { nextCursor: null, hasMore: false } });
}

describe('server settings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps disconnected messaging accounts and keeps them in the saved selection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/accounts')
          ? page([
              { id: 'ok', platform: 'whatsapp', status: 'connected' },
              { id: 'expired', platform: 'instagram', status: 'disconnected' },
              { id: 'ads', platform: 'metaads', status: 'connected' },
            ])
          : page([{ id: 'p1', name: 'Default' }]),
      ),
    );

    const result = await fetchMessageAccounts({ forceRefresh: true });
    if (result instanceof Response) throw new Error('unexpected upstream failure');
    expect(result.accounts.map((a) => a.id)).toEqual(['ok', 'expired']);

    const cookie = serializeSettingsCookie(['expired']).split(';')[0];
    expect(readSettings({ accounts: result.accounts, cookieHeader: cookie })).toEqual({
      selectedAccountIds: ['expired'],
    });
  });
});
