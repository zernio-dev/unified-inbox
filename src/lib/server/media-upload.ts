import { passthrough, sendJson, zernioFetch } from './zernio';

export function attachmentTypeOf(contentType: string): 'image' | 'video' | 'audio' | 'file' {
  if (contentType.startsWith('image/')) return 'image';
  if (contentType.startsWith('video/')) return 'video';
  if (contentType.startsWith('audio/')) return 'audio';
  return 'file';
}

export async function uploadMedia(file: File): Promise<{ url: string } | Response> {
  const contentType = file.type.split(';')[0].trim() || 'application/octet-stream';
  const created = await sendJson({
    path: '/media/uploads',
    body: { filename: file.name || 'attachment', contentType, size: file.size },
    idempotent: true,
  });
  if (!created.ok) return passthrough(created);
  const upload = (await created.json()) as { id: string; uploadUrl: string };

  const put = await fetch(upload.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body: file,
  });
  if (!put.ok) {
    return Response.json(
      { error: { code: 'upload_failed', message: 'Could not upload the attachment.' } },
      { status: 502 },
    );
  }

  const completed = await zernioFetch(`/media/uploads/${encodeURIComponent(upload.id)}/complete`, {
    method: 'POST',
  });
  if (!completed.ok) return passthrough(completed);
  const { url } = (await completed.json()) as { url: string };
  return { url };
}
