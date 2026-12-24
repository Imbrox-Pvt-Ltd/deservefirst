'use client';

/**
 * Web · components/theme-editor/ShortcutsDialog.tsx
 * Every key the editor listens to.
 * Layer: web.
 */

import { BlockStack, Modal, Text, color, useTranslate } from '@deservefirst/ui';

import { SHORTCUTS, isMac, shortcutKeys } from './shortcuts';

export function ShortcutsDialog({ onClose }: { readonly onClose: () => void }) {
  const t = useTranslate();
  const mac = isMac();
  return (
    <Modal open title={t('themes.keys.title')} onClose={onClose} secondaryAction={{ content: t('themes.picker.close'), onAction: onClose }}>
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        <BlockStack gap="400">
          {SHORTCUTS.map(({ group, keys }) => (
            <BlockStack gap="150" key={group}>
              <Text as="h3" variant="headingSm">
                {t(`themes.keys.group.${group}`)}
              </Text>
              {keys.map(([id, combination]) => (
                <div key={id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <Text as="span">{t(`themes.keys.${id}`)}</Text>
                  <span style={{ display: 'inline-flex', gap: 4, whiteSpace: 'nowrap' }}>
                    {shortcutKeys(combination, mac).map((name) => (
                      <kbd
                        key={name}
                        style={{ padding: '1px 6px', borderRadius: 4, background: color('surfaceSelected'), color: color('text'), font: 'inherit' }}
                      >
                        {name}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </BlockStack>
          ))}
        </BlockStack>
      </div>
    </Modal>
  );
}
