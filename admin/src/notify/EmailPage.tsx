// The page of every email the admin sends, built from React Email's parts (https://react.email):
// they write the nested tables and the Outlook fixes that mail apps need. Styles are inline, since
// mail apps drop most stylesheets. The shop's order emails share this look (../src/orders/OrderEmail.tsx).
import type {CSSProperties, ReactNode} from 'react';
import {Body, Button, Column, Container, Head, Heading, Html, Img, Link, Preview, Row, Section, Text, render} from 'react-email';
import {APP_NAME} from '../app';
import type {Email} from './email.server';

const INK = '#111111';
const MUTED = '#6D6D6D';
const BLUE = '#031CFE';
const CREAM = '#FEF6E6';
const PAPER = '#FFFFFF';
const FONT = `Jost, Futura, 'Avenir Next', 'Century Gothic', 'Segoe UI', Helvetica, Arial, sans-serif`;
const CARD = 520;

const type = (size: number, leading: number, color = INK, fontWeight = 400): CSSProperties => ({fontFamily: FONT, fontSize: `${size}px`, lineHeight: `${leading}px`, fontWeight, color});

const styles = (origin: string) => `
@font-face { font-family: 'Jost'; font-style: normal; font-weight: 100 900; src: url('${origin}/email/jost.woff2') format('woff2'); }
:root { color-scheme: light only; }
@media (max-width: ${CARD + 32}px) {
  .card { padding: 24px !important; }
  .frame { padding-left: 8px !important; padding-right: 8px !important; }
}`;

/** Space above a block. As padding, on a cell: Outlook on Windows drops a table's margins. */
const Below = ({gap, children}: {gap: number; children: ReactNode}) => <Section style={{paddingTop: `${gap}px`}}>{children}</Section>;

function EmailPage({email: {title, body, action, code}, origin}: {email: Email; origin: string}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{__html: styles(origin)}} />
      </Head>
      <Body style={{backgroundColor: CREAM, margin: 0, WebkitTextSizeAdjust: '100%'}}>
        <Preview useTitleTag={false}>{body.replace(/\s+/g, ' ')}</Preview>
        <Container tdClassName="frame" style={{maxWidth: `${CARD + 32}px`, padding: '32px 16px'}}>
          <Row align="center" width="auto">
            <Column valign="middle" style={{paddingRight: '8px'}}>
              <Img src={`${origin}/email/tiung.png`} width={32} height={34} alt="" />
            </Column>
            <Column valign="middle">
              <Link href={origin} style={type(24, 28, BLUE, 500)}>
                {APP_NAME}
              </Link>
            </Column>
          </Row>
          <Below gap={24}>
            <Section tdClassName="card" style={{backgroundColor: PAPER, borderRadius: '32px', padding: '40px'}}>
              <Heading style={{...type(28, 32, INK, 500), margin: 0}}>{title}</Heading>
              {code && (
                <Below gap={24}>
                  <Section style={{backgroundColor: CREAM, borderRadius: '24px', padding: '24px', textAlign: 'center'}}>
                    <Text style={{...type(40, 48, INK, 500), letterSpacing: '0.12em', margin: 0}}>{code}</Text>
                  </Section>
                </Below>
              )}
              {body.split(/\n{2,}/).map((paragraph, index) => (
                <Text key={index} style={{...type(16, 24), margin: '16px 0 0', whiteSpace: 'pre-line'}}>
                  {paragraph}
                </Text>
              ))}
              {action && (
                <Below gap={24}>
                  {/* The colour is on the cell, so the whole pill shows where a link cannot be a block. */}
                  <Section style={{backgroundColor: BLUE, borderRadius: '32px', textAlign: 'center'}}>
                    <Button href={action.href} style={{...type(16, 24, PAPER, 500), display: 'block', padding: '16px', textAlign: 'center'}}>
                      {action.label}
                    </Button>
                  </Section>
                </Below>
              )}
            </Section>
          </Below>
          <Text style={{...type(13, 16, MUTED), textAlign: 'center', margin: '24px 0 0'}}>{`${APP_NAME}, Cake Jalan Tiung`}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const emailHtml = (email: Email, origin: string) => render(<EmailPage email={email} origin={origin} />);
