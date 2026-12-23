'use client';

/**
 * Web · components/theme-editor/CreateTemplateDialog.tsx
 * A second layout for one kind of page, starting from one that exists.
 * Layer: web.
 */

import { useState, useTransition } from 'react';

import { Banner, BlockStack, Modal, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { createThemeTemplate } from '../../app/actions/theme-library';
import {
  readTemplatePath,
  templateLabel,
  templateTypeLabel,
  themeMessage,
} from '../../lib/theme-messages';

/** Kinds where one record can use a different layout from the next. */
const WITH_ALTERNATES = ['product', 'collection', 'page', 'blog', 'article'];

export function alternateTypes(templates: readonly string[]): readonly string[] {
  const usable = templates
    .map(readTemplatePath)
    .filter((template) => !template.code && WITH_ALTERNATES.includes(template.type));
  return [...new Set(usable.map((template) => template.type))];
}

export function CreateTemplateDialog({
  themeId,
  templates,
  startingFrom,
  onClose,
  onCreated,
}: {
  readonly themeId: string;
  readonly templates: readonly string[];
  /** The template on screen, which is usually the one being copied. */
  readonly startingFrom: string;
  readonly onClose: () => void;
  readonly onCreated: (templatePath: string) => void;
}) {
  const t = useTranslate();
  const types = alternateTypes(templates);
  const basesOf = (kind: string) =>
    templates.filter((path) => {
      const read = readTemplatePath(path);
      return read.type === kind && !read.code;
    });

  const open = readTemplatePath(startingFrom);
  const fromHere = types.includes(open.type) && !open.code;
  const [type, setType] = useState(fromHere ? open.type : (types[0] ?? ''));
  const [basedOn, setBasedOn] = useState(fromHere ? startingFrom : (basesOf(type)[0] ?? ''));
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      setError(null);
      const result = await createThemeTemplate(themeId, { type, name: name.trim(), basedOn });
      if (result.ok && result.data) onCreated(result.data.templatePath);
      else setError(themeMessage(t, result));
    });

  return (
    <Modal
      open
      title={t('themes.editor.createTemplate')}
      onClose={onClose}
      secondaryAction={{ content: t('products.archive.cancel'), onAction: onClose }}
      primaryAction={{
        content: t('themes.editor.createTemplate.create'),
        loading: pending,
        disabled: name.trim() === '',
        onAction: create,
      }}
    >
      <BlockStack gap="300">
        {error ? (
          <Banner tone="critical">
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}
        <Select
          label={t('themes.editor.createTemplate.type')}
          options={types.map((value) => ({ value, label: templateTypeLabel(t, value) }))}
          value={type}
          onChange={(next) => {
            setType(next);
            setBasedOn(basesOf(next)[0] ?? '');
          }}
        />
        <TextField
          label={t('themes.editor.createTemplate.name')}
          value={name}
          onChange={setName}
          autoComplete="off"
        />
        <Select
          label={t('themes.editor.createTemplate.basedOn')}
          options={basesOf(type).map((value) => ({
            value,
            label: templateLabel(t, value, templates),
          }))}
          value={basedOn}
          onChange={setBasedOn}
        />
      </BlockStack>
    </Modal>
  );
}
