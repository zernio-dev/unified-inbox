import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const params = new URL(req.url).searchParams;
  const accountId = encodeURIComponent(params.get('accountId') ?? '');
  const user = encodeURIComponent(params.get('user') ?? '');
  return proxy({ req, path: `/channels/whatsapp/${accountId}/blocked-users/${user}` });
}
