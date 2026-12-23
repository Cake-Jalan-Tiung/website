import {createRouter} from '@tanstack/react-router';
import {routeTree} from './routeTree.gen';
import {Failed, NotFound} from './shell/Failed';

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // The frame's content area scrolls, not the window.
    scrollToTopSelectors: ['[role=main]'],
    defaultPreload: 'intent',
    // What someone is about to act on is read when they arrive, not when they pointed at the link.
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: Failed,
    defaultNotFoundComponent: NotFound,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
