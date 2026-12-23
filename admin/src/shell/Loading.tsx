import {Skeleton} from '@astryxdesign/core/Skeleton';
import {VStack} from '@astryxdesign/core/Stack';
import {VisuallyHidden} from '@astryxdesign/core/VisuallyHidden';

/** A page on its way, in the shape most of them have: a title, then rows. */
export function Loading() {
  return (
    <VStack gap={6} padding={5} maxWidth={1120} width="100%" aria-busy>
      <VisuallyHidden role="status">Loading</VisuallyHidden>
      <Skeleton width={240} height={32} />
      <VStack gap={3}>{[1, 2, 3, 4].map((row) => <Skeleton key={row} height={56} index={row} />)}</VStack>
    </VStack>
  );
}
