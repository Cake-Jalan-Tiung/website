// The one way a server function gets a database: through a signed-in person. test/guards.test.ts checks
// that every server function uses it. What that person may do is each service's own check.
import {redirect} from '@tanstack/react-router';
import {createMiddleware} from '@tanstack/react-start';
import {getRequestHeaders} from '@tanstack/react-start/server';
import type {z} from 'zod';
import {firstProblem} from '../lib/fields';
import {Refusal} from './refusal';
import {deliverLater, readContext} from './session.server';

export const signedIn = createMiddleware({type: 'function'}).server(async ({next, method}) => {
  const ctx = await readContext(getRequestHeaders());
  if (!ctx) throw redirect({to: '/sign-in'});
  const result = await next({context: {ctx}});
  if (method === 'POST') deliverLater();
  return result;
});

/** Checks what was sent, and answers with the first thing wrong in words a person can act on. */
export const check =
  <Schema extends z.ZodType>(schema: Schema) =>
  (input: z.input<Schema>): z.output<Schema> => {
    const result = schema.safeParse(input);
    if (!result.success) throw new Refusal(firstProblem(result.error));
    return result.data;
  };
