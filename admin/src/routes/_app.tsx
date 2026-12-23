import {Outlet, createFileRoute, useLocation} from '@tanstack/react-router';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Badge} from '@astryxdesign/core/Badge';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {ArrowRightStartOnRectangleIcon} from '@heroicons/react/24/outline';
import {APP_NAME} from '../app';
import {signOut} from '../auth/client';
import {ROLE_LABELS} from '../auth/roles';
import {getMe} from '../home/functions';
import {Mark} from '../ui/Mark';
import {isUnder, sectionsFor} from '../shell/modules';

/** Everything behind the sign-in. Who may see what is each service's check; this only frames it. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async () => ({me: await getMe()}),
  component: Frame,
});

function Frame() {
  const {me} = Route.useRouteContext();
  const {pathname} = useLocation();
  return (
    <AppShell
      mobileNav={{defaultIsMobile: me.isPhone}}
      sideNav={
        <SideNav
          header={<SideNavHeading heading={APP_NAME} icon={<Mark size={32} />} subheading="Cake Jalan Tiung" headingHref="/" />}
          footer={
            <SideNavSection title="Account" isHeaderHidden>
              <SideNavItem label={`${me.name} · ${ROLE_LABELS[me.role]}`} icon={<Avatar name={me.name} size="xsm" />} href={me.employeeId ? '/me/details' : undefined} />
              <SideNavItem label="Sign out" icon={ArrowRightStartOnRectangleIcon} onClick={() => void signOut()} />
            </SideNavSection>
          }>
          {sectionsFor(me).map((section) => (
            <SideNavSection key={section.title} title={section.title} isHeaderHidden={!section.isTitleShown}>
              {section.items.map(({label, href, icon, count}) => (
                <SideNavItem key={href} label={label} href={href} icon={icon} isSelected={isUnder(href, pathname)} endContent={count === 'unread' && me.unread > 0 ? <Badge label={me.unread} variant="info" /> : undefined} />
              ))}
            </SideNavSection>
          ))}
        </SideNav>
      }>
      <Outlet />
    </AppShell>
  );
}
