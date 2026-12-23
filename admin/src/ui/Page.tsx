// The frame of every page: where you are, what it's for, what you can do, then the content.
import type {ReactNode} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Heading} from '@astryxdesign/core/Heading';
import {Link} from '@astryxdesign/core/Link';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';

/** `reading` for forms and single lists, `wide` for tables. */
type Width = 'reading' | 'wide';
const WIDTHS: Record<Width, number> = {reading: 720, wide: 1120};

export function Page({title, description, actions, back, width = 'wide', children}: {title: string; description?: ReactNode; actions?: ReactNode; back?: {href: string; label: string}; width?: Width; children: ReactNode}) {
  return (
    <VStack gap={6} padding={5} paddingBlockEnd={10} maxWidth={WIDTHS[width]} width="100%">
      <VStack gap={2}>
        {back && <Link href={back.href} isStandalone color="secondary">← {back.label}</Link>}
        <HStack gap={3} wrap="wrap" vAlign="center">
          <StackItem size="fill">
            <Heading level={1}>{title}</Heading>
          </StackItem>
          {actions && <HStack gap={2} wrap="wrap">{actions}</HStack>}
        </HStack>
        {description && <Text as="p" display="block" color="secondary">{description}</Text>}
      </VStack>
      {children}
    </VStack>
  );
}

/** One part of a page, under its own heading. */
export function Part({title, description, actions, children}: {title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode}) {
  return (
    <VStack gap={3} as="section">
      <HStack gap={3} wrap="wrap" vAlign="center">
        <StackItem size="fill">
          <Heading level={2}>{title}</Heading>
        </StackItem>
        {actions}
      </HStack>
      {description && <Text as="p" display="block" color="secondary">{description}</Text>}
      {children}
    </VStack>
  );
}

/** One part of an overview, in a frame of its own: a heading, a word on how things stand, and the way to the rest of it. */
export function Panel({title, summary, link, children}: {title: string; summary?: string; link?: {href: string; label: string}; children: ReactNode}) {
  return (
    <Card padding={5}>
      <VStack gap={4} as="section">
        <VStack gap={0.5}>
          <HStack gap={3} vAlign="center">
            <StackItem size="fill">
              <Heading level={2}>{title}</Heading>
            </StackItem>
            {link && <Link href={link.href} isStandalone>{link.label}</Link>}
          </HStack>
          {summary && <Text color="secondary">{summary}</Text>}
        </VStack>
        {children}
      </VStack>
    </Card>
  );
}
