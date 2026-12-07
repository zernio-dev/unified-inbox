import {
  hasApiKey,
  invalidJsonResponse,
  missingKeyResponse,
  passthrough,
  proxy,
  readJsonObject,
  sendJson,
} from '@/lib/server/zernio';

function blockedUsersPath(accountId: string): string {
  return `/channels/whatsapp/${encodeURIComponent(accountId)}/blocked-users`;
}

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const accountId = new URL(req.url).searchParams.get('accountId') ?? '';
  return proxy({ req, path: blockedUsersPath(accountId), query: ['limit', 'cursor'] });
}

async function changeBlockedUsers(req: Request, method: 'POST' | 'DELETE'): Promise<Response> {
  const body = await readJsonObject(req);
  if (!body) return invalidJsonResponse();
  return passthrough(
    await sendJson({
      path: blockedUsersPath(String(body.accountId ?? '')),
      body: { users: body.users },
      method,
    }),
  );
}

export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  return changeBlockedUsers(req, 'POST');
}

export async function DELETE(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  return changeBlockedUsers(req, 'DELETE');
}
