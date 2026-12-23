import {useEffect, type ReactNode} from 'react';
import {HeadContent, Outlet, Scripts, createRootRoute, useRouter} from '@tanstack/react-router';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@fontsource-variable/jost/wght.css';
import '../index.css';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import {LayerProvider} from '@astryxdesign/core/Layer';
import {LinkProvider} from '@astryxdesign/core/Link';
import {Theme} from '@astryxdesign/core/theme';
import jost from '@fontsource-variable/jost/files/jost-latin-wght-normal.woff2?url';
import {APP_NAME} from '../app';
import {defaultThemeSlug, themeModes, themes} from '../astryx-themes';
import {AppLink} from '../ui/link';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {charSet: 'utf-8'},
      {name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover'},
      {name: 'theme-color', content: 'white'},
      {name: 'robots', content: 'noindex, nofollow'},
      {name: 'apple-mobile-web-app-title', content: APP_NAME},
      {title: APP_NAME},
    ],
    links: [
      {rel: 'preload', href: jost, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous'},
      {rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32'},
      {rel: 'apple-touch-icon', href: '/apple-touch-icon.png'},
      {rel: 'manifest', href: '/manifest.webmanifest'},
    ],
  }),
  shellComponent: Shell,
  component: () => (
    <>
      <FocusAfterMove />
      <Outlet />
    </>
  ),
});

/** A page reached in place starts as a loaded one would: focus on its content, so a screen reader reads on. */
function FocusAfterMove() {
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe('onResolved', ({fromLocation, pathChanged}) => {
        if (!fromLocation || !pathChanged) return;
        const main = document.querySelector<HTMLElement>('main, [role=main]');
        main?.setAttribute('tabindex', '-1');
        main?.focus({preventScroll: true});
      }),
    [router],
  );
  return null;
}

function Shell({children}: {children: ReactNode}) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Theme theme={themes[defaultThemeSlug]} mode={themeModes[defaultThemeSlug]}>
          <InternationalizationProvider locale="en-MY">
            <LinkProvider component={AppLink}>
              <LayerProvider>{children}</LayerProvider>
            </LinkProvider>
          </InternationalizationProvider>
        </Theme>
        <Scripts />
      </body>
    </html>
  );
}
