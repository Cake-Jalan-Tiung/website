// The page of an order email, built from React Email's parts (https://react.email): they write the
// nested tables and the Outlook fixes that mail apps need. The look is the site's own tokens,
// written inline, since mail apps drop most stylesheets. What it says comes from email.ts.
import type {CSSProperties, ReactNode} from 'react';
import {Body, Button, Column, Container, Head, Heading, Html, Img, Link, Preview, Row, Section, Text, render} from 'react-email';
import {photoFor} from '../storefront/photos';
import {color, radius, space, tracking, typeScale, weight, type TypeRole} from '../system/tokens';
import type {EmailContent} from './email';

/**
 * The marks as scripts/build-email-art.mjs draws them into public/email/, at the size shown here:
 * mail apps show no SVG. Rerun `pnpm email-art` after changing a size.
 */
const ART = {
  lockup: {src: '/email/lockup.png', width: 240, height: 156, alt: 'Cake Jalan Tiung, baking the world a little sweeter'},
  tiung: {src: '/email/tiung.png', width: 112, height: 119, alt: ''},
  icon: {src: '/email/tiung-icon.png', width: 32, height: 34, alt: ''},
  iconOnCream: {src: '/email/tiung-icon-cream.png', width: 32, height: 34, alt: ''},
} as const;
/** A dish's photo on the receipt; `pnpm photos` writes them at three times this. */
const PHOTO = 56;
/** The card is the site's reading measure with room either side. */
const CARD = 600;

/**
 * Jost where the mail app loads web fonts (Apple Mail does); its nearest system cousins elsewhere.
 * Paper Mono (SIL OFL 1.1, public/email/PaperMono-*.woff2 from github.com/paper-design/paper-mono)
 * sets what a till slip would print: labels, the code, times and money. Sentences stay in Jost.
 */
const FONTS = {
  sans: `Jost, Futura, 'Avenir Next', 'Century Gothic', 'Segoe UI', Helvetica, Arial, sans-serif`,
  mono: `'Paper Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`,
} as const;
type Face = keyof typeof FONTS;
/** Mono is wide already: its capitals take less of the site's tracking, and big numbers none of the tightening. */
const MONO_CAPS_TRACKING = 0.08;

// React Email's own Font sets one face on every element, which would undo the pairing above.
const styles = (origin: string) => `
@font-face { font-family: 'Jost'; font-style: normal; font-weight: 100 900; src: url('${origin}/email/jost.woff2') format('woff2'); }
@font-face { font-family: 'Paper Mono'; font-style: normal; font-weight: 400; src: url('${origin}/email/PaperMono-Regular.woff2') format('woff2'); }
@font-face { font-family: 'Paper Mono'; font-style: normal; font-weight: 500; src: url('${origin}/email/PaperMono-Medium.woff2') format('woff2'); }
:root { color-scheme: light only; }
@media (max-width: ${CARD + space.md}px) {
  .px { padding-left: ${space.md}px !important; padding-right: ${space.md}px !important; }
  .frame { padding-left: ${space.xs}px !important; padding-right: ${space.xs}px !important; }
}
/* Phones: at full size the bird leaves the order code no room to spare. */
@media (max-width: 430px) {
  .px { padding-left: ${space.sm}px !important; padding-right: ${space.sm}px !important; }
  .bird { width: 60px !important; height: auto !important; }
}`;

/** A type role from the site's scale. Labels are always mono. */
function type(role: TypeRole, ink: string = color.ink, face: Face = role === 'label' ? 'mono' : 'sans'): CSSProperties {
  const step = typeScale[role];
  const siteTracking = step.tracking ? `${tracking[step.tracking]}em` : 'normal';
  return {
    fontFamily: FONTS[face],
    fontSize: `${step.size}px`,
    lineHeight: `${step.leading}px`,
    fontWeight: weight[step.weight],
    letterSpacing: face === 'sans' ? siteTracking : step.caps ? `${MONO_CAPS_TRACKING}em` : 'normal',
    ...(step.caps ? {textTransform: 'uppercase'} : {}),
    color: ink,
  };
}

/** Space above a block. As padding, on a cell: Outlook on Windows drops a table's margins. */
const Below = ({gap, children}: {gap: number; children: ReactNode}) => <Section style={{paddingTop: `${gap}px`}}>{children}</Section>;

/** A line of text, with only the space above it that it is given. */
const Line = ({style, above = 0, children}: {style: CSSProperties; above?: number; children: ReactNode}) => <Text style={{...style, margin: `${above}px 0 0`}}>{children}</Text>;

const Art = ({origin, art, className}: {origin: string; art: (typeof ART)[keyof typeof ART]; className?: string}) => (
  <Img className={className} src={origin + art.src} width={art.width} height={art.height} alt={art.alt} />
);

/** The order at a glance: the code to give, when, and where. */
function Summary({content: {origin, code, handover, bird}}: {content: EmailContent}) {
  return (
    <Section style={{backgroundColor: color['cream-100'], borderRadius: `${radius.md}px`, padding: `${space.md}px`}}>
      <Row>
        <Column valign="top">
          <Line style={type('label', color.muted)}>Order code</Line>
          <Line style={type('head', color.ink, 'mono')} above={space.xs}>
            {code}
          </Line>
        </Column>
        {bird && (
          <Column valign="bottom" align="right" style={{paddingLeft: `${space.sm}px`}}>
            <Art origin={origin} art={ART.tiung} className="bird" />
          </Column>
        )}
      </Row>
      <Line style={type('label', color.muted)} above={space.md}>
        {handover.label}
      </Line>
      {handover.time && (
        <Line style={type('subhead', color.ink, 'mono')} above={space.xs}>
          {handover.time}
        </Line>
      )}
      <Line style={type('body')} above={space.xs}>
        {handover.mapHref ? handover.address : `To ${handover.address}`}
      </Line>
      {handover.mapHref && (
        <Line style={type('body')} above={space.xs}>
          <Link href={handover.mapHref} style={{color: color.blue}}>
            Open in Google Maps ↗
          </Link>
        </Line>
      )}
    </Section>
  );
}

/** A dish's photo, or the Burung Tiung on cream for a dish that has none. */
function DishPhoto({origin, dishId}: {origin: string; dishId: string}) {
  if (photoFor(dishId)) return <Img src={`${origin}/email/dishes/${dishId}.jpg`} width={PHOTO} height={PHOTO} alt="" style={{borderRadius: `${radius.sm}px`}} />;
  const side = (PHOTO - ART.iconOnCream.width) / 2;
  const top = (PHOTO - ART.iconOnCream.height) / 2;
  return (
    <Section style={{backgroundColor: color['cream-100'], borderRadius: `${radius.sm}px`, padding: `${top}px ${side}px`}}>
      <Art origin={origin} art={ART.iconOnCream} />
    </Section>
  );
}

const amount: CSSProperties = {whiteSpace: 'nowrap', paddingLeft: `${space.sm}px`};

function Receipt({origin, receipt}: {origin: string; receipt: NonNullable<EmailContent['receipt']>}) {
  return (
    <>
      <Heading as="h2" style={{...type('label', color.muted), margin: `${space.lg}px 0 0`}}>
        Your order
      </Heading>
      {receipt.items.map((item, index) => (
        <Below key={index} gap={space.sm}>
          <Row>
            <Column width={PHOTO} style={{width: `${PHOTO}px`}}>
              <DishPhoto origin={origin} dishId={item.dishId} />
            </Column>
            <Column style={{paddingLeft: `${space.sm}px`}}>
              <Line style={type('body')}>{item.name}</Line>
              <Line style={type('caption', color.muted, 'mono')}>{`${item.quantity} × ${item.unit}`}</Line>
            </Column>
            <Column align="right" style={{...type('body', color.ink, 'mono'), ...amount}}>
              {item.amount}
            </Column>
          </Row>
        </Below>
      ))}
      {receipt.delivery && (
        <Below gap={space.md}>
          <Row>
            <Column style={type('body')}>{receipt.delivery.label}</Column>
            <Column align="right" style={{...type('body', color.ink, 'mono'), ...amount}}>
              {receipt.delivery.amount}
            </Column>
          </Row>
        </Below>
      )}
      <Below gap={receipt.delivery ? space.xs : space.md}>
        <Row>
          <Column style={{...type('subhead'), fontWeight: weight.medium}}>Total</Column>
          <Column align="right" style={{...type('subhead', color.ink, 'mono'), fontWeight: weight.medium, ...amount}}>
            {receipt.total}
          </Column>
        </Row>
      </Below>
      {receipt.paid && (
        <Line style={type('caption', color.muted, 'mono')} above={space.xs}>
          {receipt.paid}
        </Line>
      )}
      {receipt.note && (
        <Below gap={space.md}>
          <Section style={{backgroundColor: color['cream-100'], borderRadius: `${radius.md}px`, padding: `${space.sm}px ${space.md}px`}}>
            <Line style={type('label', color.muted)}>Your note</Line>
            <Line style={type('body')} above={space.xs}>
              {receipt.note}
            </Line>
          </Section>
        </Below>
      )}
    </>
  );
}

function OrderEmail({content}: {content: EmailContent}) {
  const {origin, store, action, receipt} = content;
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
        <title>{content.heading}</title>
        <style dangerouslySetInnerHTML={{__html: styles(origin)}} />
      </Head>
      <Body style={{backgroundColor: color['cream-100'], margin: 0, WebkitTextSizeAdjust: '100%'}}>
        <Preview useTitleTag={false}>{content.preview}</Preview>
        <Container tdClassName="frame" style={{maxWidth: `${CARD + space.sm * 2}px`, padding: `${space.lg}px ${space.sm}px`}}>
          <Link href={origin}>
            <Img src={origin + ART.lockup.src} width={ART.lockup.width} height={ART.lockup.height} alt={ART.lockup.alt} style={{margin: '0 auto'}} />
          </Link>
          <Below gap={space.md}>
            <Section tdClassName="px" style={{backgroundColor: color.paper, borderRadius: `${radius.lg}px`, padding: `${space.lg}px`}}>
              <Heading style={{...type('head'), margin: 0}}>{content.heading}</Heading>
              <Line style={type('body')} above={space.xs}>
                {content.lead}
              </Line>
              <Below gap={space.md}>
                <Summary content={content} />
              </Below>
              <Below gap={space.sm}>
                {/* The colour is on the cell, so the whole pill shows where a link cannot be a block. */}
                <Section style={{backgroundColor: color.blue, borderRadius: `${radius.lg}px`, textAlign: 'center'}}>
                  <Button href={action.href} style={{...type('body', color.paper), fontWeight: weight.medium, display: 'block', padding: `${space.sm}px`, textAlign: 'center'}}>
                    {action.label}
                  </Button>
                </Section>
              </Below>
              <Line style={type('body')} above={space.sm}>
                {content.after}
              </Line>
              {receipt && <Receipt origin={origin} receipt={receipt} />}
              <Below gap={space.lg}>
                <Row align="left" width="auto">
                  <Column valign="middle" style={{paddingRight: `${space.sm}px`}}>
                    <Art origin={origin} art={ART.icon} />
                  </Column>
                  <Column valign="middle">
                    <Line style={type('body')}>{store.signOff}</Line>
                    <Line style={type('caption', color.muted)}>
                      Questions? Call{' '}
                      <Link href={store.phone.href} style={{color: color.blue}}>
                        {store.phone.display}
                      </Link>
                    </Line>
                  </Column>
                </Row>
              </Below>
            </Section>
          </Below>
          {store.legalName && (
            <Line style={{...type('caption', color.muted), textAlign: 'center'}} above={space.md}>
              {store.legalName}
            </Line>
          )}
        </Container>
      </Body>
    </Html>
  );
}

export const orderEmailHtml = (content: EmailContent) => render(<OrderEmail content={content} />);
