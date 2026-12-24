'use client';

/**
 * Web · components/theme-editor/SettingRow.tsx
 * One setting of a section or a block: its control, or the field it shows.
 *
 * What was typed is kept beside a connected setting, so disconnecting gives it
 * back, today or after the theme was saved and opened again.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import { canConnect, fixedKey, isConnected, partsOfSetting } from '@deservefirst/contracts';
import { BlockStack, Button, useTranslate } from '@deservefirst/ui';

import { ConnectDialog } from './ConnectDialog';
import { ConnectedSetting } from './ConnectedSetting';
import { SettingInput, type SettingDefinition } from './SettingInput';
import type { ThemeAbout } from './types';

export function SettingRow({
  setting,
  values,
  about,
  connectable,
  disabled = false,
  onChange,
}: {
  readonly setting: SettingDefinition;
  /** Every value of the section or block, by setting. */
  readonly values: Readonly<Record<string, unknown>>;
  /** What the page is about. Null for a header, a footer and the theme's own settings. */
  readonly about: ThemeAbout | null;
  readonly connectable: boolean;
  readonly disabled?: boolean;
  onChange(settingId: string, value: unknown): void;
}) {
  const t = useTranslate();
  const [connecting, setConnecting] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const { id } = setting;
  const value = id ? (values[id] ?? setting.default) : undefined;

  /** The button that was pressed is replaced, and the keyboard goes on from what took its place. */
  const focusOn = (what: string) => setTimeout(() => row.current?.querySelector<HTMLElement>(what)?.focus());

  const input = (
    <SettingInput
      setting={setting}
      value={value}
      values={values}
      about={about}
      disabled={disabled}
      onChange={(next) => id && onChange(id, next)}
    />
  );
  if (!id || !connectable || !canConnect(setting.type)) return input;

  const connected = isConnected(setting.type, value);
  // Words around a field are written by hand, so they stay in a box to write in.
  const alone = connected && partsOfSetting(value as string).length === 1;
  const kept = values[fixedKey(id)] ?? (isConnected(setting.type, setting.default) ? undefined : setting.default);

  return (
    <div ref={row}>
      <BlockStack gap="100">
        {connected ? (
          <ConnectedSetting
            setting={setting}
            value={value as string}
            fixed={kept}
            about={about}
            disabled={disabled}
            onChange={() => setConnecting(true)}
            onDisconnect={() => {
              onChange(id, kept ?? (setting.type.endsWith('_list') ? [] : ''));
              focusOn('input, textarea, button');
            }}
          />
        ) : null}
        {alone ? null : input}
        {connected ? null : (
          <div data-connect>
            <Button
              size="slim"
              variant="tertiary"
              disabled={disabled}
              onClick={() => setConnecting(true)}
              accessibilityLabel={t('kit.about', { name: t('themes.connect.open'), value: setting.label ?? id })}
            >
              {t('themes.connect.open')}
            </Button>
          </div>
        )}
        {connecting ? (
          <ConnectDialog
            setting={setting}
            about={about}
            onClose={() => {
              setConnecting(false);
              focusOn('[data-connect] button');
            }}
            onConnect={(source) => {
              if (!connected) onChange(fixedKey(id), value ?? null);
              onChange(id, source);
              setConnecting(false);
              focusOn('[data-connect] button');
            }}
          />
        ) : null}
      </BlockStack>
    </div>
  );
}
