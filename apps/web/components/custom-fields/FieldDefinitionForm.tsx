'use client';

/**
 * Web · components/custom-fields/FieldDefinitionForm.tsx
 * Adding a field, and changing one.
 *
 * What a field holds and the name themes read it by are asked once and then
 * shown, not editable: values are stored under them. Who may see it is a
 * switch with its consequence written beside it, because a field that is on is
 * read by every visitor.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  CUSTOM_FIELD_LIMITS, CUSTOM_FIELD_TYPES, DEFAULT_FIELD_NAMESPACE, canBeUnique, canFilterBy, fieldKeyFrom, holdsEntries,
  rulesFor, settingsPaths,
  storePaths, type CustomFieldDefinition, type CustomFieldType, type FieldOwner,
} from '@deservefirst/contracts';
import {
  Banner, BlockStack, Button, Checkbox, InlineStack, Link, Select, SettingsCard, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { deleteFieldDefinition, saveFieldDefinition } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import { fieldPath } from '../../lib/custom-data-paths';
import { ConfirmDelete } from '../content/ConfirmDelete';
import { SaveFrame, useRefusalText, type Refusal } from '../content/SaveFrame';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import type { HiddenFieldDto } from './HiddenFields';
import { bringsBack, type FieldReach } from './held-fields';
import { RuleInputs, ruleForm, type RuleForm } from './RuleInputs';

export interface ContentTypeChoice {
  readonly id: string;
  readonly name: string;
}

interface Form {
  readonly name: string;
  /** `namespace.key`, and empty while the name is making it. */
  readonly address: string;
  readonly description: string;
  readonly type: CustomFieldType;
  readonly contentTypeId: string;
  readonly onStorefront: boolean;
  readonly pinned: boolean;
  readonly rules: RuleForm;
  readonly filterable: boolean;
  readonly uniqueValues: boolean;
}

const formOf = (field: CustomFieldDefinition | null): Form => ({
  name: field?.name ?? '',
  address: field ? `${field.namespace}.${field.key}` : '',
  description: field?.description ?? '',
  type: field?.type ?? 'single_line_text',
  contentTypeId: field?.contentTypeId ?? '',
  onStorefront: field?.onStorefront ?? true,
  pinned: field?.pinned ?? true,
  rules: ruleForm(field?.rules),
  filterable: field?.filterable ?? false,
  uniqueValues: field?.uniqueValues ?? false,
});

/** `author` alone is a key in the usual namespace. */
function split(address: string): { namespace: string; key: string } {
  const at = address.indexOf('.');
  return at < 0
    ? { namespace: DEFAULT_FIELD_NAMESPACE, key: address.trim() }
    : { namespace: address.slice(0, at).trim(), key: address.slice(at + 1).trim() };
}

export function FieldDefinitionForm({
  handle,
  owner,
  field,
  contentTypes,
  hidden,
  reach,
  canPublish,
}: {
  readonly handle: string;
  readonly owner: FieldOwner;
  /** Null for a field nobody has saved yet. */
  readonly field: CustomFieldDefinition | null;
  readonly contentTypes: readonly ContentTypeChoice[];
  /** Deleted fields that still hold values: adding one of them again brings those back. */
  readonly hidden: readonly HiddenFieldDto[];
  /** How far the records reach that hold a value in this field. */
  readonly reach: FieldReach;
  readonly canPublish: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [record, setRecord] = useState(field);
  const [base, setBase] = useState(() => formOf(field));
  const [form, setForm] = useState(base);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [deleting, setDeleting] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  useUnsavedChanges(dirty);
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const list = settingsPaths.entityMetafields(handle, owner);
  const entries = holdsEntries(form.type);
  const made = fieldKeyFrom(form.name);
  const address = form.address || (made ? `${DEFAULT_FIELD_NAMESPACE}.${made}` : '');

  // What readers have of a field is for somebody who may publish, said before anything is touched.
  const held = record !== null && !canPublish && reach !== 'draft' ? (reach === 'live' ? 'always' : reach) : null;
  const shown = held !== null && base.onStorefront;
  const back = record === null && !canPublish && form.onStorefront &&
    bringsBack(hidden, { ...split(address), type: form.type, contentTypeId: entries ? form.contentTypeId : null });

  const errorFor = (...names: readonly string[]) =>
    refusal?.field && !refusal.conflict && names.includes(refusal.field) ? refusalText(refusal) : undefined;

  const save = () => {
    if (back) return setRefusal({ field: 'key', reason: 'customField.held.back' });
    if (form.name.trim() === '') return setRefusal({ field: 'name', reason: 'content.error.nameRequired' });
    if (!record && entries && form.contentTypeId === '') {
      return setRefusal({ field: 'contentTypeId', reason: 'customField.error.contentType' });
    }
    const wording = { name: form.name, description: form.description, onStorefront: form.onStorefront, pinned: form.pinned,
      rules: form.rules, filterable: form.filterable, uniqueValues: form.uniqueValues };
    startTransition(async () => {
      const result = await attempt(() =>
        record
          ? saveFieldDefinition({ id: record.id, version: record.version }, wording)
          : saveFieldDefinition(null, {
              ...wording,
              ...split(address),
              owner,
              type: form.type,
              contentTypeId: entries ? form.contentTypeId : null,
            }),
      );
      if (!result.ok || !result.data) return setRefusal(result);
      const saved = formOf(result.data);
      setRefusal(null);
      setRecord(result.data);
      setBase(saved);
      setForm(saved);
      // Still pending until the saved field's own screen is there.
      if (!record) startTransition(() => router.replace(fieldPath(handle, owner, result.data!.id)));
      router.refresh();
    });
  };

  return (
    <SaveFrame
      dirty={dirty}
      saving={pending}
      refusal={refusal}
      onSave={save}
      onDiscard={() => {
        setForm(base);
        setRefusal(null);
      }}
      onReload={() => {
        setForm(base);
        setTimeout(() => window.location.reload());
      }}
    >
      <SettingsCard title={record ? base.name : t('customField.add')}>
        <BlockStack gap="400">
          <Link url={list}>{t(`customField.back.${owner}`)}</Link>
          {held ? (
            <Banner tone="info" title={t('contentType.held.title')}>
              <Text as="p">{t(`content.live.${held}`)}</Text>
              <Text as="p">{t(shown ? 'customField.held.shown' : 'customField.held.private')}</Text>
            </Banner>
          ) : null}
          <div role="status">
            {back ? <Banner tone="info" title={t('contentType.held.title')}><Text as="p">{t('customField.held.back')}</Text></Banner> : null}
          </div>
          <TextField
            label={t('customField.name')}
            value={form.name}
            maxLength={CUSTOM_FIELD_LIMITS.name}
            autoComplete="off"
            disabled={pending}
            onChange={(name) => set({ name })}
            error={errorFor('name')}
          />
          <TextField
            label={t('customField.key')}
            value={address}
            autoComplete="off"
            disabled={pending || record !== null}
            onChange={(next) => set({ address: next })}
            helpText={t(record ? 'customField.fixed' : 'customField.key.help')}
            error={errorFor('key', 'namespace')}
          />
          <Select
            label={t('customField.type')}
            value={form.type}
            disabled={pending || record !== null}
            // Rules belong to a kind, so they go with it.
            onChange={(type) => set({ type: type as CustomFieldType, rules: {}, filterable: false, uniqueValues: false })}
            options={CUSTOM_FIELD_TYPES.map((value) => ({ value, label: t(`metaobject.fieldType.${value}`) }))}
            helpText={t(record ? 'customField.fixed' : 'customField.type.help')}
            error={errorFor('type')}
          />
          {entries && contentTypes.length === 0 ? (
            <Text as="p">
              {t('customField.contentType.none')}{' '}
              <Link url={storePaths.metaobjects(handle)}>{t('settings.customData.manage')}</Link>
            </Text>
          ) : null}
          {entries && contentTypes.length > 0 ? (
            <Select
              label={t('customField.contentType')}
              value={form.contentTypeId}
              disabled={pending || record !== null}
              onChange={(contentTypeId) => set({ contentTypeId })}
              options={[
                ...(form.contentTypeId === '' ? [{ value: '', label: t('customField.contentType.choose') }] : []),
                ...contentTypes.map(({ id, name }) => ({ value: id, label: name })),
              ]}
              error={errorFor('contentTypeId')}
            />
          ) : null}
          <TextField
            label={t('customField.description')}
            value={form.description}
            maxLength={CUSTOM_FIELD_LIMITS.description}
            multiline={2}
            autoComplete="off"
            disabled={pending}
            onChange={(description) => set({ description })}
            helpText={t('customField.description.help')}
            error={errorFor('description')}
          />
          <Checkbox
            label={t('customField.onStorefront')}
            helpText={t('customField.onStorefront.help')}
            checked={form.onStorefront}
            disabled={pending || held !== null}
            onChange={(onStorefront) => set({ onStorefront })}
          />
          <Checkbox
            label={t('customField.pinned')}
            helpText={t('customField.pinned.help')}
            checked={form.pinned}
            disabled={pending}
            onChange={(pinned) => set({ pinned })}
          />
          <div role="alert">
            {errorFor('pinned') ? <Text as="p" tone="critical" variant="bodySm">{errorFor('pinned')}</Text> : null}
          </div>
          {rulesFor(form.type).length > 0 ? <Text as="h3" variant="headingSm">{t('contentType.field.rules')}</Text> : null}
          <RuleInputs
            type={form.type}
            value={form.rules}
            contentTypes={contentTypes}
            disabled={pending}
            choicesFixed={shown}
            onChange={(rules) => set({ rules })}
            errorFor={(rule) => errorFor(`rules.${rule}`)}
          />
          {canFilterBy(form.type) ? (
            <Checkbox
              label={t('customField.filterable')}
              helpText={t('customField.filterable.help')}
              checked={form.filterable}
              disabled={pending}
              onChange={(filterable) => set({ filterable })}
            />
          ) : null}
          {canBeUnique(form.type) ? (
            <Checkbox
              label={t('customField.uniqueValues')}
              helpText={t('customField.uniqueValues.help')}
              checked={form.uniqueValues}
              disabled={pending}
              onChange={(uniqueValues) => set({ uniqueValues })}
            />
          ) : null}
          <InlineStack gap="200">
            {record ? (
              <Button tone="critical" disabled={pending || shown} onClick={() => setDeleting(true)}>
                {t('customField.delete')}
              </Button>
            ) : (
              <Button variant="primary" loading={pending} disabled={pending || back} onClick={save}>
                {t('kit.save')}
              </Button>
            )}
          </InlineStack>
        </BlockStack>
      </SettingsCard>
      <ConfirmDelete
        open={deleting}
        title={t('customField.delete.title', { name: base.name })}
        body={t('customField.delete.body')}
        run={() => deleteFieldDefinition(record!.id)}
        onClose={() => setDeleting(false)}
        onDone={() => {
          setForm(base);
          router.push(list);
          router.refresh();
        }}
      />
    </SaveFrame>
  );
}
