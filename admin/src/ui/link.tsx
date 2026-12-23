// Every link in the app, Astryx's included (through LinkProvider in the root route). A page moves in
// place through the router; a file, another site or a new tab is the browser's.
import type {AnchorHTMLAttributes, MouseEvent, Ref} from 'react';
import {useRouter} from '@tanstack/react-router';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {ref?: Ref<HTMLAnchorElement>; to?: string};

const isPage = (href: string | undefined): href is string => href !== undefined && /^\/(?!\/|files\/|api\/)/.test(href);
const isModified = (event: MouseEvent) => event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

export function AppLink({href, to: _to, target, download, onClick, onPointerEnter, ...rest}: Props) {
  const router = useRouter();
  if (!isPage(href) || target !== undefined || download !== undefined) return <a {...rest} href={href} target={target} download={download} onClick={onClick} onPointerEnter={onPointerEnter} />;
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || isModified(event)) return;
        event.preventDefault();
        // The same page with something else on it, such as another month, stays where it is.
        void router.navigate({href, resetScroll: href.split('?')[0] !== router.state.location.pathname});
      }}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        void router.preloadRoute({to: '.', href}).catch(() => undefined);
      }}
    />
  );
}
