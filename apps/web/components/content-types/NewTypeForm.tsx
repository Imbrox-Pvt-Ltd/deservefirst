'use client';

/**
 * Web · components/content-types/NewTypeForm.tsx
 * A new content type: its name, its fields and what it does, in one save.
 *
 * Keys are made from the names as those are typed, and stay as somebody typed
 * them once they did. While it cannot be saved, the form says what is missing.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

import { NEW_CONTENT_TYPE, settingsPaths, storePaths } from '@deservefirst/contracts';
import { BlockStack, Card, Page, Text, TextField, toast, useTranslate } from '@deservefirst/ui';

import { createContentType } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import {
  followKey, followKeys, keyFor, namingKey, newRow, rulePlace, settingPlace, settingsPatch, whyNot, withKeys, type NewFieldRow,
} from '../../lib/content-type-form';
import { SaveFrame, useRefusalText, type Refusal } from '../content/SaveFrame';
import { useGuardedPush, useUnsavedChanges } from '../platform/UnsavedGuard';
import { TypeFields } from './TypeFields';
import { TypeSettingsCard } from './TypeSettingsCard';

const emptyRow = (at: number, required = false): NewFieldRow => ({
  ...newRow(at),
  ownKey: false,
  field: { key: '', name: '', type: 'single_line_text', required, description: null },
});

export function NewTypeForm({
  handle,
  contentTypes,
}: {
  readonly handle: string;
  /** The types there are, whose keys are taken and whose entries a field may point at. */
  readonly contentTypes: readonly { readonly id: string; readonly name: string; readonly type: string }[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const refusalText = useRefusalText();
  const [name, setName] = useState('');
  const [ownKey, setOwnKey] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  /** Null while the first field that can name an entry does. */
  const [displayKey, setDisplayKey] = useState<string | null>(null);
  const [settings, setSettings] = useState(NEW_CONTENT_TYPE);
  const made = useRef(1);
  // Entries need a name, so the first field starts as a required one.
  const [typed, setTyped] = useState<readonly NewFieldRow[]>(() => [emptyRow(1, true)]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /** Save was pressed while something was missing. */
  const [asked, setAsked] = useState(false);
  const [pending, startTransition] = useTransition();

  const taken = contentTypes.map(({ type }) => type);
  const type = ownKey ?? keyFor(name, 'content_type', taken);
  const rows = withKeys(typed);
  const missing = whyNot({ name, type, taken, rows });
  const dirty = name !== '' || ownKey !== null || description !== '' || displayKey !== null || typed.length !== 1 || typed[0]?.field.name !== '' ||
    settings !== NEW_CONTENT_TYPE;
  useUnsavedChanges(dirty);

  const list = storePaths.metaobjects(handle);
  const errorAt = (place: string) => (refusal?.field === place && !refusal.conflict ? refusalText(refusal) : undefined);
  /** What names a field by its key keeps naming it, though keys are made again as names are typed. */
  const change = (next: readonly NewFieldRow[]) => {
    const after = withKeys(next);
    setTyped(next);
    setDisplayKey((key) => followKey(key, rows, after));
    if (settings !== NEW_CONTENT_TYPE) setSettings(followKeys(settings, rows, after));
  };
  const patch = (row: string, part: Partial<NewFieldRow['field']>) =>
    change(typed.map((one) =>
      one.row === row ? { ...one, ownKey: part.key === undefined ? one.ownKey : part.key !== '', field: { ...one.field, ...part } } : one));
  const move = (from: number, to: number) => {
    const next = [...typed];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  const discard = () => {
    setName('');
    setOwnKey(null);
    setDescription('');
    setDisplayKey(null);
    setSettings(NEW_CONTENT_TYPE);
    setTyped([emptyRow((made.current += 1), true)]);
    setRefusal(null);
    setAsked(false);
  };

  const save = () => {
    if (pending) return;
    // Said again where the eye is, beside the button that was pressed.
    if (missing) return setAsked(true);
    startTransition(async () => {
      const result = await attempt(() =>
        createContentType({
          type,
          name: name.trim(),
          description: description.trim() || null,
          fields: rows.map(({ field }) => field),
          displayNameKey: displayKey ?? namingKey(rows),
          ...settingsPatch(NEW_CONTENT_TYPE, settings),
        }));
      setRefusal(result.ok ? null : result);
      if (!result.data) return;
      toast(t('state.saved'));
      router.push(settingsPaths.metaobjectDefinition(handle, { id: result.data.id, type }));
    });
  };

  return (
    <Page narrowWidth title={t('metaobjects.add')} backAction={{ content: t('nav.store.metaobjects'), onAction: () => go(list) }}>
      <SaveFrame dirty={dirty} saving={pending} refusal={refusal ?? (asked && missing ? { field: 'form', ...missing } : null)} onSave={save} onDiscard={discard} onReload={() => window.location.reload()}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <BlockStack gap="400">
            <div role="status">
              {missing ? <Text as="p" tone="subdued">{t(missing.reason, missing.params)}</Text> : null}
            </div>

            <Card>
              <BlockStack gap="400">
                <TextField
                  label={t('metaobjects.column.name')}
                  placeholder={t('createForm.metaobject-definition.name.example')}
                  value={name}
                  maxLength={255}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setName}
                />
                <TextField
                  label={t('newType.key')}
                  helpText={t('newType.key.help')}
                  value={type}
                  autoComplete="off"
                  disabled={pending}
                  // Emptied, it is made from the name again.
                  onChange={(value) => setOwnKey(value === '' ? null : value)}
                />
                <TextField
                  label={t('metaobjects.column.description')}
                  helpText={t('contentType.description.help')}
                  value={description}
                  multiline={2}
                  autoComplete="off"
                  disabled={pending}
                  error={errorAt('description')}
                  onChange={setDescription}
                />
              </BlockStack>
            </Card>

            <TypeFields
              rows={rows}
              disabled={pending}
              contentTypes={contentTypes}
              onAdd={() => change([...typed, emptyRow((made.current += 1))])}
              onChange={patch}
              onMove={move}
              onRemove={(row) => change(typed.filter((one) => one.row !== row))}
              errorFor={(key, rule) => errorAt(rulePlace(key, rule))}
            />

            <TypeSettingsCard
              typeName={name}
              fields={rows.map(({ field }) => field)}
              saved={NEW_CONTENT_TYPE}
              value={settings}
              displayKey={displayKey ?? namingKey(rows) ?? ''}
              disabled={pending}
              redirects={false}
              listTemplates={null}
              onChange={setSettings}
              onDisplayKey={setDisplayKey}
              onRedirects={() => undefined}
              errorFor={(setting) => errorAt(settingPlace(setting))}
            />
          </BlockStack>
          {/* The save bar is outside the form; without a button of its own, Enter would do nothing. */}
          <button type="submit" hidden />
        </form>
      </SaveFrame>
    </Page>
  );
}
