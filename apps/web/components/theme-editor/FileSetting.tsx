'use client';

/**
 * Web · components/theme-editor/FileSetting.tsx
 * A picture or a video of a theme: chosen from Files or uploaded there, its
 * alternative text and focal point, and taken away again.
 *
 * What is stored is the file's address, as themes have always held it. So an
 * address somebody typed still works, stays as it is and can still be typed.
 * Layer: web.
 */

import {
  BlockStack,
  Box,
  Button,
  InlineStack,
  Spinner,
  Text,
  TextField,
  useLocale,
  useTranslate,
} from '@deservefirst/ui';
import { useParams } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';

import { fileToEdit } from '../../app/actions/media-library';
import { answered, failureText, isPicture, libraryFileId, type FileDetailDto, type FileLimitsDto } from '../../lib/media';
import { FileDetails } from '../FileDetails';
import { FileThumb } from '../FileParts';
import { FilePicker } from '../FilePicker';

/** Shows the page again when what changed is the file and not the theme. */
export const PreviewRefresh = createContext<() => void>(() => undefined);

interface Read {
  readonly address: string;
  /** Null when Files has no such file, or somebody else's store has. */
  readonly file: FileDetailDto | null;
  readonly limits: FileLimitsDto;
  readonly canManage: boolean;
}

export function FileSetting({
  kind,
  accept,
  label,
  helpText,
  value,
  onChange,
  disabled = false,
}: {
  readonly kind: 'image' | 'video';
  /** The types the theme takes, when it names some. */
  readonly accept?: readonly string[];
  readonly label: string;
  readonly helpText?: string;
  readonly value: string;
  readonly onChange: (address: string) => void;
  readonly disabled?: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const handle = String(useParams().handle ?? '');
  const refreshPreview = useContext(PreviewRefresh);
  const labelId = useId();
  const choose = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<'pick' | 'edit' | null>(null);
  const [typing, setTyping] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const id = libraryFileId(value);
  const turn = useRef(0);
  const load = useCallback(async (): Promise<Read | null> => {
    const mine = ++turn.current;
    if (!id) return null;
    const result = await answered(fileToEdit(handle, id));
    if (mine !== turn.current) return null;
    setFailure(result.ok ? null : failureText(t, result));
    const now = result.ok ? { address: value, ...result.data } : null;
    if (now) setRead(now);
    return now;
  }, [handle, id, t, value]);
  useEffect(() => void load(), [load]);

  const known = read !== null && id !== null && libraryFileId(read.address) === id ? read : null;
  const file = known?.file ?? null;
  const typed = value !== '' && id === null;
  const named = (words: string) => t('kit.about', { name: words, value: label });
  const words = (key: string) => t(`themes.file.${kind}.${key}`);
  const types = (accept ?? []).filter((type) => type.startsWith(`${kind}/`)).join(',') || `${kind}/*`;

  const button = (text: string, onClick: () => void, quiet = false) => (
    <Button
      size="slim"
      variant={quiet ? 'tertiary' : undefined}
      disabled={disabled}
      onClick={onClick}
      accessibilityLabel={named(text)}
    >
      {text}
    </Button>
  );

  return (
    <div role="group" aria-labelledby={labelId}>
      <BlockStack gap="150">
        <span id={labelId}>
          <Text as="span" variant="bodyMd">
            {label}
          </Text>
        </span>
        <Box borderWidth="025" borderColor={known && !file ? 'critical' : 'border'} padding="200" borderRadius="200">
          <BlockStack gap="200">
            {id === null ? (
              typed ? null : (
                <Text as="span" variant="bodySm" tone="subdued">
                  {t('themes.picker.nothing')}
                </Text>
              )
            ) : file ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', overflowWrap: 'anywhere' }}>
                <span style={{ flex: 'none' }}>
                  <FileThumb file={{ ...file, alt: '' }} size={64} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <Text as="p" variant="bodySm" fontWeight="medium">
                    {file.name}
                  </Text>
                  {isPicture(file.mimeType) ? (
                    <Text as="p" variant="bodySm" tone="subdued">
                      {file.alt.trim() ? t('themes.file.alt', { alt: file.alt }) : t('files.alt.missing')}
                    </Text>
                  ) : null}
                </span>
              </div>
            ) : known ? (
              <Text as="p" variant="bodySm" tone="critical">
                {words('missing')}
              </Text>
            ) : failure ? (
              <Text as="p" variant="bodySm" tone="critical">
                {failure}
              </Text>
            ) : (
              <Spinner accessibilityLabel={t('files.loading')} size="small" />
            )}
            {typed || typing ? (
              <TextField
                label={named(t('themes.file.address'))}
                labelHidden
                value={value}
                onChange={onChange}
                placeholder="https://"
                disabled={disabled}
                autoComplete="off"
              />
            ) : null}
            <InlineStack gap="150">
              <div ref={choose}>{button(words(value === '' ? 'choose' : 'change'), () => setDialog('pick'))}</div>
              {file && known?.canManage && !file.locked
                ? button(t(isPicture(file.mimeType) ? 'themes.file.editPicture' : 'themes.file.edit'), () => setDialog('edit'), true)
                : null}
              {value === ''
                ? typing
                  ? null
                  : button(t('themes.file.address'), () => setTyping(true), true)
                : button(t('themes.file.remove'), () => {
                    setTyping(false);
                    onChange('');
                    // The button that was pressed is gone, and the keyboard goes on from here.
                    setTimeout(() => choose.current?.querySelector('button')?.focus());
                  }, true)}
            </InlineStack>
          </BlockStack>
        </Box>
        {helpText ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {helpText}
          </Text>
        ) : null}
      </BlockStack>

      <FilePicker
        open={dialog === 'pick'}
        accept={types}
        onClose={() => setDialog(null)}
        onSelect={({ url }) => {
          setTyping(false);
          onChange(url);
        }}
      />
      {dialog === 'edit' && file && known ? (
        <FileDetails
          handle={handle}
          id={file.id}
          locale={locale}
          canManage={known.canManage}
          limits={known.limits}
          onClose={() => setDialog(null)}
          onChanged={() =>
            void load().then((now) => {
              // A replaced file has a new address. Anything else is only seen by drawing the page again.
              if (now?.file && now.file.url !== value && now.file.url !== file.url) onChange(now.file.url);
              else refreshPreview();
            })
          }
        />
      ) : null}
    </div>
  );
}
