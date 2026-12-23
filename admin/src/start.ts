import {createCsrfMiddleware, createMiddleware, createStart} from '@tanstack/react-start';
import {isNotFound, isRedirect} from '@tanstack/react-router';
import {Refusal} from './server/refusal';

/**
 * A refusal's words reach the person; anything else is ours to know about. The log keeps the real
 * error, and the page gets one that says nothing of how the inside works.
 */
const speakPlainly = createMiddleware({type: 'function'}).server(async ({next}) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof Refusal) throw new Error(error.message);
    if (isRedirect(error) || isNotFound(error) || error instanceof Response) throw error;
    console.error(error);
    throw new Error('Something went wrong on our side. Try again.');
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [createCsrfMiddleware({filter: ({handlerType}) => handlerType === 'serverFn'})],
  functionMiddleware: [speakPlainly],
}));
