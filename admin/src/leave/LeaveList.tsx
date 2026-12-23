// Leave requests in rows, with whatever the person looking may do to each.
import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {formatRange} from '../lib/dates';
import {useAction} from '../ui/action';
import {FormDialog, useValues} from '../ui/form';
import {LEAVE_STATES, State} from '../ui/show';
import {attachPaper, cancelLeave, decideLeave} from './functions';
import {PAPER_MAX_BYTES} from './input';
import type {LeaveRow} from './leave.server';
import {formatHalves} from './rules';

const PARTS = {full: '', am: ', morning', pm: ', afternoon'};

export function LeaveList({rows, hasNames}: {rows: LeaveRow[]; hasNames: boolean}) {
  const {isBusy, run} = useAction();
  const confirm = useImperativeAlertDialog();
  const [declining, setDeclining] = useState<LeaveRow | null>(null);
  const [attaching, setAttaching] = useState<LeaveRow | null>(null);
  const cancel = (row: LeaveRow) =>
    confirm.show({
      title: 'Cancel this leave?',
      description: `${row.type}, ${formatRange(row.from, row.to)}. The days go back to the balance.`,
      actionLabel: 'Cancel leave',
      cancelLabel: 'Keep it',
      onAction: () => {
        confirm.hide();
        void run(() => cancelLeave({data: {id: row.id}}), {done: 'Leave cancelled'});
      },
    });
  return (
    <>
      <List hasDividers edge="flush">
        {rows.map((row) => (
          <ListItem
            key={row.id}
            align="start"
            label={hasNames ? `${row.name}: ${formatRange(row.from, row.to)}` : formatRange(row.from, row.to)}
            description={
              <VStack gap={1}>
                <Text color="secondary">{row.type}{PARTS[row.part]}, {formatHalves(row.halves)}{row.reason ? ` · ${row.reason}` : ''}</Text>
                {row.decisionNote && <Text color="secondary">{row.decider ?? 'Manager'}: {row.decisionNote}</Text>}
                <HStack gap={3} wrap="wrap" vAlign="center">
                  {row.hasPaper && <Link href={`/files/leave/${row.id}`} target="_blank">See the paper</Link>}
                  {row.isPaperMissing && row.state !== 'declined' && row.state !== 'cancelled' && (hasNames ? <Text color="secondary">No paper attached yet</Text> : <Button size="sm" label="Attach the paper" onClick={() => setAttaching(row)} />)}
                  {row.canDecide && (
                    <>
                      <Button size="sm" variant="primary" label="Approve" isDisabled={isBusy} onClick={() => void run(() => decideLeave({data: {id: row.id, isApproved: true, note: ''}}), {done: `${row.name}’s leave is approved`})} />
                      <Button size="sm" label="Turn down" isDisabled={isBusy} onClick={() => setDeclining(row)} />
                    </>
                  )}
                  {row.canCancel && !row.canDecide && <Button size="sm" label="Cancel leave" isDisabled={isBusy} onClick={() => cancel(row)} />}
                </HStack>
              </VStack>
            }
            endContent={<State {...LEAVE_STATES[row.state]} />}
          />
        ))}
      </List>
      {confirm.element}
      {declining && <DeclineDialog row={declining} onClose={() => setDeclining(null)} />}
      {attaching && <PaperDialog row={attaching} onClose={() => setAttaching(null)} />}
    </>
  );
}

function DeclineDialog({row, onClose}: {row: LeaveRow; onClose: () => void}) {
  const {values, bind} = useValues({note: ''});
  return (
    <FormDialog onClose={onClose} title={`Turn down ${row.name}’s leave?`} subtitle={`${row.type}, ${formatRange(row.from, row.to)}`} submit="Turn down" done="They’ve been told" onSubmit={() => decideLeave({data: {id: row.id, isApproved: false, note: values.note}})}>
      <TextArea label="Tell them why" isOptional rows={3} {...bind('note')} />
    </FormDialog>
  );
}

function PaperDialog({row, onClose}: {row: LeaveRow; onClose: () => void}) {
  const [file, setFile] = useState<File | null>(null);
  const send = () => {
    const form = new FormData();
    form.set('id', row.id);
    if (file) form.set('paper', file);
    return attachPaper({data: form});
  };
  return (
    <FormDialog onClose={onClose} title="Attach the paper" subtitle={`${row.type}, ${formatRange(row.from, row.to)}`} submit="Attach" done="Paper attached" isDisabled={!file} onSubmit={send}>
      <PaperInput value={file} onChange={setFile} />
    </FormDialog>
  );
}

export function PaperInput({value, onChange, isOptional}: {value: File | null; onChange: (file: File | null) => void; isOptional?: boolean}) {
  return <FileInput label="Photo or PDF" description="PDF, JPEG or PNG, up to 10 MB." accept="application/pdf,image/jpeg,image/png" maxSize={PAPER_MAX_BYTES} isOptional={isOptional} value={value} onChange={(picked) => onChange(Array.isArray(picked) ? (picked[0] ?? null) : picked)} />;
}
