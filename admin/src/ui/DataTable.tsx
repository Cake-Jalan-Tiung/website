// Records to look through: a table where there is room, and on a phone each record's name over its values.
import type {ReactNode} from 'react';
import {getRouteApi} from '@tanstack/react-router';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Table, type TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';

const app = getRouteApi('/_app');
/** Too narrow for a table. The server goes by the browser's own word, so the first paint is right. */
export const usePhone = (): boolean => useMediaQuery('(max-width: 640px)', app.useRouteContext().me.isPhone);

export type Column<Row extends Record<string, unknown>> = TableColumn<Row> & {header: string; renderCell: (row: Row) => ReactNode};

export function DataTable<Row extends Record<string, unknown>>({rows, columns: [name, ...values], idOf, isCompact = false}: {
  rows: readonly Row[];
  /** The first names the record. */
  columns: readonly [Column<Row>, ...Column<Row>[]];
  idOf: keyof Row & string;
  isCompact?: boolean;
}) {
  const isPhone = usePhone();
  if (!isPhone) return <Table data={[...rows]} columns={[name, ...values]} idKey={idOf} density={isCompact ? 'compact' : 'balanced'} hasHover />;
  return (
    <VStack gap={4} role="list">
      {rows.map((row, i) => (
        <VStack key={String(row[idOf])} gap={1} role="listitem">
          {i > 0 && <Divider />}
          {name.renderCell(row)}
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
