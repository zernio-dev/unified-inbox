import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  return proxy({ req, path: `/conversations/${encodeURIComponent(conversationId)}` });
}

export async function PUT(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  return proxy({
    req,
    path: `/conversations/${encodeURIComponent(conversationId)}`,
    method: 'PATCH',
    bodyFields: ['status'],
  });
}
