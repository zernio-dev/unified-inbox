import { fetchMessageAccounts, readSettings } from '@/lib/server/settings';
import {
  forwardQuery,
  hasApiKey,
  invalidJsonResponse,
  jsonWithUpstreamHeaders,
  missingKeyResponse,
  passthrough,
  pickFields,
  readJsonObject,
  sendJson,
  zernioFetch,
  zernioV1Fetch,
} from '@/lib/server/zernio';

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();

  const qs = forwardQuery(req, ['platform', 'accountId', 'status', 'sort', 'limit', 'cursor']);
  const upstream = await zernioFetch(
    `/conversations${qs}${qs ? '&' : '?'}include=unreadCount`,
  );
  if (!upstream.ok) return passthrough(upstream);

  // With an explicit accountId the caller already scoped the result; otherwise
  // apply the cookie-selected account set server-side.
  if (new URL(req.url).searchParams.has('accountId')) return passthrough(upstream);

  const result = await fetchMessageAccounts();
  if (result instanceof Response) return result;
  const { selectedAccountIds } = readSettings({
    accounts: result.accounts,
    cookieHeader: req.headers.get('cookie'),
  });
  const selected = new Set(selectedAccountIds);

  const body = (await upstream.json()) as { data?: { accountId?: string }[] };
  const data = (body.data ?? []).filter(
    (c) => typeof c.accountId === 'string' && selected.has(c.accountId),
  );
  // Spread preserves pagination and meta (incl. meta.failedAccounts) as-is.
  return jsonWithUpstreamHeaders({ ...body, data }, upstream);
}

export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const body = await readJsonObject(req);
  if (!body) return invalidJsonResponse();
  if (body.platform === 'reddit') return startRedditConversation(body);
  return passthrough(
    await sendJson({
      path: '/messages',
      body: pickFields(body, ['accountId', 'to', 'toUsername', 'message', 'template']),
      idempotent: true,
    }),
  );
}

async function startRedditConversation(body: Record<string, unknown>): Promise<Response> {
  const created = await zernioV1Fetch('/inbox/conversations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      accountId: body.accountId,
      participantUsername: body.toUsername,
      message: body.message,
    }),
  });
  if (!created.ok) return passthrough(created);
  const { data } = (await created.json()) as { data?: { conversationId?: string } };
  const conversationId = await findV2ConversationId({
    accountId: String(body.accountId),
    platformConversationId: data?.conversationId,
  });
  if (!conversationId) {
    return Response.json(
      {
        error: {
          code: 'conversation_not_listed',
          message:
            'The message was sent, but the new conversation is not listed yet. Refresh the inbox to open it instead of sending again.',
        },
      },
      { status: 502 },
    );
  }
  return Response.json({ conversationId }, { status: 201 });
}

async function findV2ConversationId(opts: {
  accountId: string;
  platformConversationId?: string;
}): Promise<string | undefined> {
  const res = await zernioFetch(
    `/conversations?accountId=${encodeURIComponent(opts.accountId)}&limit=100`,
  );
  if (!res.ok) return undefined;
  const { data } = (await res.json()) as {
    data?: { id: string | null; platformConversationId: string }[];
  };
  const match = data?.find(
    (c) => c.platformConversationId === opts.platformConversationId || c.id === opts.platformConversationId,
  );
  return match?.id ?? undefined;
}
