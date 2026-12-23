// Downloads: the same sign-in and the same service checks as every page, answered as a file.
import type {Context} from './context.server';
import {Refusal} from './refusal';
import {readContext} from './session.server';

export type Download = {name: string; type: string; body: BodyInit; isInline?: boolean};

export async function fileResponse(request: Request, make: (ctx: Context) => Promise<Download>): Promise<Response> {
  const ctx = await readContext(request.headers);
  if (!ctx) return Response.redirect(new URL('/sign-in', request.url).href, 302);
  try {
    const {name, type, body, isInline} = await make(ctx);
    const plain = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
    return new Response(body, {
      headers: {
        'Content-Type': type,
        'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        // Someone else's file, opened on our address: it may be looked at and nothing more.
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; sandbox",
      },
    });
  } catch (error) {
    if (error instanceof Refusal) return new Response(error.message, {status: error.status, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    console.error(error);
    return new Response('Something went wrong on our side. Try again.', {status: 500});
  }
}
