import { attachmentTypeOf, uploadMedia } from '@/lib/server/media-upload';
import {
  hasApiKey,
  invalidJsonResponse,
  missingKeyResponse,
  passthrough,
  pickFields,
  readJsonObject,
  sendJson,
  zernioFetch,
} from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string }> };

const SEND_FIELDS = [
  'message',
  'replyTo',
  'buttons',
  'quickReplies',
  'interactive',
  'template',
  'location',
  'contacts',
];

export async function GET(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const incoming = new URL(req.url).searchParams;
  const params = new URLSearchParams({ sort: 'sent-desc', include: 'metadata,editHistory' });
  for (const key of ['limit', 'cursor']) {
    const value = incoming.get(key);
    if (value !== null) params.set(key, value);
  }
  return passthrough(
    await zernioFetch(`/conversations/${encodeURIComponent(conversationId)}/messages?${params}`),
  );
}

export async function POST(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;

  const contentType = req.headers.get('content-type') ?? '';
  const fields = contentType.includes('multipart/form-data')
    ? await multipartSendFields(req)
    : await jsonSendFields(req);
  if (fields instanceof Response) return fields;

  return passthrough(
    await sendJson({ path: '/messages', body: { conversationId, ...fields }, idempotent: true }),
  );
}

async function jsonSendFields(req: Request): Promise<Record<string, unknown> | Response> {
  const body = await readJsonObject(req);
  if (!body) return invalidJsonResponse();
  return pickFields(body, SEND_FIELDS);
}

async function multipartSendFields(req: Request): Promise<Record<string, unknown> | Response> {
  const form = await req.formData().catch(() => null);
  const file = form?.get('attachment');
  if (!form || !(file instanceof File)) {
    return Response.json(
      { error: 'attachment is required', code: 'invalid_field_value' },
      { status: 400 },
    );
  }
  const uploaded = await uploadMedia(file);
  if (uploaded instanceof Response) return uploaded;

  const message = form.get('message');
  const replyTo = form.get('replyTo');
  return {
    attachmentUrl: uploaded.url,
    attachmentType: attachmentTypeOf(file.type),
    ...(file.name ? { attachmentName: file.name } : {}),
    ...(typeof message === 'string' && message ? { message } : {}),
    ...(typeof replyTo === 'string' && replyTo ? { replyTo } : {}),
    ...(form.get('voiceNote') === 'true' ? { voiceNote: true } : {}),
  };
}
