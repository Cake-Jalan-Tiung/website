// Records to look through: a table where there is room, and on a phone each record's name over its values.
import type {MouseEvent, ReactNode} from 'react';
import {getRouteApi} from '@tanstack/react-router';
import {ChevronRightIcon} from '@heroicons/react/24/outline';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {pixel, Table, useTableSortable, useTableSortableState, type TableColumn, type TablePlugin} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {VisuallyHidden} from '@astryxdesign/core/VisuallyHidden';

const app = getRouteApi('/_app');
/** Too narrow for a table. The server goes by the browser's own word, so the first paint is right. */
export const usePhone = (): boolean => useMediaQuery('(max-width: 640px)', app.useRouteContext().me.isPhone);

export type Column<Row extends Record<string, unknown>> = TableColumn<Row> & {header: string; renderCell: (row: Row) => ReactNode};
export type Sort = {sortKey: string; direction: 'ascending' | 'descending'};

/** Pressing a record anywhere follows the link in its name. The link itself serves the keyboard and screen readers. */
function openRecord(event: MouseEvent<HTMLElement>) {
  const {currentTarget: record, target} = event;
  if (target instanceof Element && target.closest('a, button')) return;
  // Someone copying a figure out of the row isn't opening it.
  if (window.getSelection()?.toString()) return;
  const link = record.querySelector<HTMLAnchorElement>('a[href]');
  if (event.metaKey || event.ctrlKey) window.open(link?.href, '_blank', 'noopener');
  else link?.click();
}
const POINTER = {cursor: 'pointer'} as const;
const Arrow = () => <Icon icon={ChevronRightIcon} size="sm" color="secondary" />;

/** The first column names the record and links to it. A column with `sortable` can be sorted by its key. */
export function DataTable<Row extends Record<string, unknown>>({rows, columns: [name, ...values], idOf, sort, isCompact = false}: {
  rows: readonly Row[];
  columns: readonly [Column<Row>, ...Column<Row>[]];
  idOf: keyof Row & string;
  /** The order to start in; as given, without one. */
  sort?: Sort;
  isCompact?: boolean;
}) {
  const isPhone = usePhone();
  const {sortedData, sortConfig} = useTableSortableState<Row>({data: [...rows], defaultSort: sort && [sort], allowUnsortedState: false});
  const sorting = useTableSortable<Row>(sortConfig);
  const opening: TablePlugin<Row> = {transformBodyRow: (row) => ({...row, htmlProps: {...row.htmlProps, onClick: openRecord, style: {...row.htmlProps.style, ...POINTER}}})};
  if (!isPhone)
    return (
      <Card padding={4}>
        <Table
          data={sortedData}
          columns={[name, ...values, {key: 'open', header: <VisuallyHidden>Open</VisuallyHidden>, width: pixel(48), align: 'end', renderCell: Arrow}]}
          idKey={idOf}
          density={isCompact ? 'compact' : 'spacious'}
          hasHover
          plugins={{sorting, opening}}
        />
      </Card>
    );
  return (
    <VStack gap={4} role="list">
      {sortedData.map((row, i) => (
        <VStack key={String(row[idOf])} gap={2} role="listitem" onClick={openRecord} style={POINTER}>
          {i > 0 && <Divider />}
          <HStack gap={2} vAlign="center">
            <StackItem size="fill">{name.renderCell(row)}</StackItem>
            <Arrow />
          </HStack>
          {values.map(({key, header, renderCell}) => {
            const value = renderCell(row);
            return value === null ? null : (
              <HStack key={key} gap={4}>
                <StackItem size="fill"><Text color="secondary">{header}</Text></StackItem>
                {value}
              </HStack>
            );
          })}
        </VStack>
      ))}
    </VStack>
  );
}
