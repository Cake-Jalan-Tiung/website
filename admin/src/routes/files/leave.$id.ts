import {createFileRoute} from '@tanstack/react-router';
import {env} from 'cloudflare:workers';
import {readPaper} from '../../leave/leave.server';
import {fileResponse} from '../../server/file-response.server';

export const Route = createFileRoute('/files/leave/$id')({
  server: {
    handlers: {
      GET: ({request, params}) =>
        fileResponse(request, async (ctx) => {
          const {object, name} = await readPaper(ctx, env.FILES, params.id);
          return {name, type: object.httpMetadata?.contentType ?? 'application/octet-stream', body: object.body, isInline: true};
        }),
    },
  },
});
