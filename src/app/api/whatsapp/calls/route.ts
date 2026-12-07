import {
  hasApiKey,
  invalidJsonResponse,
  missingKeyResponse,
  passthrough,
  pickFields,
  readJsonObject,
  sendJson,
} from '@/lib/server/zernio';

export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const body = await readJsonObject(req);
  if (!body) return invalidJsonResponse();
  const upstream =
    body.action === 'send_call_permission_request'
      ? await sendJson({
          path: '/calls/permission-requests',
          body: pickFields(body, ['accountId', 'to', 'bodyText']),
          idempotent: true,
        })
      : await sendJson({
          path: '/calls/whatsapp',
          body: pickFields(body, ['accountId', 'to', 'forwardTo', 'recordOverride']),
          idempotent: true,
        });
  return passthrough(upstream);
}
