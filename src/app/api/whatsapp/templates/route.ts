import type { ZernioTemplate } from '@/lib/types';
import { fetchAllPages, hasApiKey, missingKeyResponse } from '@/lib/server/zernio';

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const accountId = new URL(req.url).searchParams.get('accountId') ?? '';
  const result = await fetchAllPages<ZernioTemplate>(
    `/channels/whatsapp/${encodeURIComponent(accountId)}/templates`,
  );
  return result instanceof Response ? result : Response.json(result);
}
