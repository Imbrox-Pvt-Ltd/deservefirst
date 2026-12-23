'use client';

/**
 * UI · kit/rich-text/dialogs.tsx
 * What the editor asks for before it inserts: a link, a video, a table, an
 * image's description.
 *
 * Each one checks the answer with the rule the save will use. An address the
 * sanitiser would drop is refused here, beside the field, rather than accepted
 * and then missing from the published page.
 * Layer: ui.
 */

import { useState, type ReactNode } from 'react';

import {
  EMAIL_MAX, IMAGE_SPACING_MAX, sanitiseRichText, videoEmbedFrom, type ImageLayout,
} from '@deservefirst/contracts';

import { useTranslate } from '../../i18n/provider';
import { Checkbox } from '../Checkbox';
import { Modal, type ModalAction } from '../Modal';
import { Select } from '../Select';
import { BlockStack } from '../Stack';
import { TextField } from '../TextField';
import type { LinkValue } from './dom';

export const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** One opening tag, with every value escaped. A blank value is still written. */
export const markup = (tag: string, attributes: Readonly<Record<string, string>>): string =>
  `<${tag}${Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join('')}>`;

/** The address as it will be stored, or null when it would not be. */
export function linkAddress(input: string): string | null {
  const typed = input.trim();
  if (typed === '') return null;
  // slow-pattern: EMAIL_MAX, checked in the same line.
  const isEmail = typed.length <= EMAIL_MAX && /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(typed);
  const isAddressed = /^(?:[a-z][a-z0-9+.-]*:(?!\d)|[/#?])/i.test(typed);
  const address = isEmail ? `mailto:${typed}` : isAddressed ? typed : `https://${typed}`;
  const kept = sanitiseRichText(`<a href="${escapeAttribute(address)}">x</a>`, 'staffContent').html;
  return kept.includes('href=') ? address : null;
}

/** Enter submits from any field, which a Modal's own buttons do not provide. */
function Ask({
  title, onClose, primary, secondary, children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly primary: ModalAction;
  readonly secondary?: ModalAction;
  readonly children: ReactNode;
}) {
  const t = useTranslate();
  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      primaryAction={primary}
      secondaryAction={secondary ?? { content: t('richtext.cancel'), onAction: onClose }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // The dialog can sit inside the page's own form.
          event.stopPropagation();
          primary.onAction();
        }}
      >
        <BlockStack gap="300">{children}</BlockStack>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function LinkDialog({
  initial, askText, onSubmit, onRemove, onClose,
}: {
  readonly initial: LinkValue | null;
  readonly askText: boolean;
  readonly onSubmit: (link: LinkValue, text: string) => void;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [href, setHref] = useState(initial?.href ?? '');
  const [text, setText] = useState('');
  const [newTab, setNewTab] = useState(initial?.newTab ?? false);
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    const address = linkAddress(href);
    if (!address) return setError(t('richtext.link.invalid'));
    onSubmit({ href: address, newTab }, text.trim());
  };
  return (
    <Ask
      title={t(initial ? 'richtext.link.edit' : 'richtext.link.add')}
      onClose={onClose}
      primary={{ content: t(initial ? 'richtext.apply' : 'richtext.insert'), onAction: submit }}
      secondary={initial ? { content: t('richtext.link.remove'), onAction: onRemove } : undefined}
    >
      <TextField
        label={t('richtext.link.address')} value={href} onChange={setHref} error={error}
        autoFocus autoComplete="off" inputMode="url" helpText={t('richtext.link.help')}
      />
      {askText ? (
        <TextField label={t('richtext.link.text')} value={text} onChange={setText} autoComplete="off" />
      ) : null}
      <Checkbox label={t('richtext.link.newTab')} checked={newTab} onChange={setNewTab} />
    </Ask>
  );
}

export function VideoDialog({
  onSubmit, onClose,
}: {
  readonly onSubmit: (html: string) => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [address, setAddress] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | undefined>();
  const submit = () => {
    const src = videoEmbedFrom(address);
    if (!src) return setError(t('richtext.video.invalid'));
    const name = title.trim() || t('richtext.video');
    onSubmit(`${markup('iframe', { src, title: name })}</iframe>`);
  };
  return (
    <Ask
      title={t('richtext.video.add')} onClose={onClose}
      primary={{ content: t('richtext.insert'), onAction: submit }}
    >
      <TextField
        label={t('richtext.video.address')} value={address} onChange={setAddress} error={error}
        autoFocus autoComplete="off" helpText={t('richtext.video.help')}
      />
      <TextField
        label={t('richtext.video.title')} value={title} onChange={setTitle} autoComplete="off"
        helpText={t('richtext.video.title.help')}
      />
    </Ask>
  );
}

export function TableDialog({
  onSubmit, onClose,
}: {
  readonly onSubmit: (rows: number, columns: number, header: boolean) => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [rows, setRows] = useState('3');
  const [columns, setColumns] = useState('3');
  const [header, setHeader] = useState(true);
  const count = (value: string, limit: number) =>
    /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= limit ? Number(value) : null;
  const rowCount = count(rows, 50);
  const columnCount = count(columns, 10);
  return (
    <Ask
      title={t('richtext.table')} onClose={onClose}
      primary={{
        content: t('richtext.insert'),
        disabled: !rowCount || !columnCount,
        onAction: () => (rowCount && columnCount ? onSubmit(rowCount, columnCount, header) : undefined),
      }}
    >
      <TextField
        label={t('richtext.table.rows')} type="number" min={1} max={50} value={rows} onChange={setRows}
        autoFocus error={rowCount ? undefined : t('richtext.table.range', { max: 50 })}
      />
      <TextField
        label={t('richtext.table.columns')} type="number" min={1} max={10} value={columns}
        onChange={setColumns} error={columnCount ? undefined : t('richtext.table.range', { max: 10 })}
      />
      <Checkbox label={t('richtext.table.header')} checked={header} onChange={setHeader} />
    </Ask>
  );
}

export interface ImageDetails {
  readonly alt: string;
  readonly width: string;
  readonly layout: ImageLayout;
}

export function ImageDialog({
  initial, onSubmit, onRemove, onClose,
}: {
  readonly initial: ImageDetails;
  readonly onSubmit: (details: ImageDetails) => void;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [alt, setAlt] = useState(initial.alt);
  const [width, setWidth] = useState(initial.width);
  const [align, setAlign] = useState(initial.layout.align ?? '');
  const [wrap, setWrap] = useState(initial.layout.wrap);
  const [spacing, setSpacing] = useState(initial.layout.spacing === 0 ? '' : String(initial.layout.spacing));
  const widthValid = width.trim() === '' || /^[1-9]\d{0,3}$/.test(width.trim());
  const spacingValid = /^\d{0,3}$/.test(spacing.trim()) && Number(spacing.trim()) <= IMAGE_SPACING_MAX;
  const valid = widthValid && spacingValid;
  // Text can only flow beside a picture that stands to one side.
  const canWrap = align === 'left' || align === 'right';
  const submit = () => {
    if (!valid) return;
    onSubmit({
      alt: alt.trim(),
      width: width.trim(),
      layout: {
        align: (align || null) as ImageLayout['align'],
        wrap: canWrap && wrap,
        spacing: Number(spacing.trim()),
      },
    });
  };
  return (
    <Ask
      title={t('richtext.image.edit')} onClose={onClose}
      primary={{
        content: t('richtext.apply'),
        disabled: !valid,
        onAction: submit,
      }}
      secondary={{ content: t('richtext.image.remove'), onAction: onRemove }}
    >
      <TextField
        label={t('richtext.image.alt')} value={alt} onChange={setAlt} autoFocus autoComplete="off"
        helpText={t('richtext.image.alt.help')}
      />
      <TextField
        label={t('richtext.image.width')} value={width} onChange={setWidth} inputMode="numeric"
        autoComplete="off" helpText={t('richtext.image.width.help')}
        error={widthValid ? undefined : t('richtext.image.width.invalid')}
      />
      <TextField
        label={t('richtext.image.spacing')} value={spacing} onChange={setSpacing} inputMode="numeric"
        autoComplete="off" helpText={t('richtext.image.spacing.help')}
        error={spacingValid ? undefined : t('richtext.image.spacing.invalid', { max: IMAGE_SPACING_MAX })}
      />
      <Select
        label={t('richtext.image.align')} value={align} onChange={(next) => setAlign(next as typeof align)}
        options={(['', 'left', 'center', 'right'] as const).map((value) => ({
          value,
          label: t(`richtext.image.align.${value || 'none'}`),
        }))}
      />
      <Checkbox
        label={t('richtext.image.wrap')} checked={canWrap && wrap} disabled={!canWrap} onChange={setWrap}
        helpText={canWrap ? undefined : t('richtext.image.wrap.help')}
      />
    </Ask>
  );
}
