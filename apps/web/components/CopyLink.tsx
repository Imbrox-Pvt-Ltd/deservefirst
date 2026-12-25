'use client';

/**
 * Web · components/CopyLink.tsx
 * Copies an address or a handle and says so, or says that the browser would not.
 * Layer: web.
 */

import { Button, useTranslate } from '@deservefirst/ui';
import { useEffect, useState } from 'react';

function useCopied(text: string) {
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = () => {
    // Absent on an insecure origin, where calling it would throw.
    if (!navigator.clipboard) return setState('refused');
    navigator.clipboard.writeText(text).then(
      () => setState('copied'),
      () => setState('refused'),
    );
  };
  return { state, copy };
}

export function CopyLink({ url, name }: { readonly url: string; readonly name: string }) {
  const t = useTranslate();
  const { state, copy } = useCopied(url);
  const label = t(state === 'idle' ? 'files.copy' : `files.copy.${state}`);
  return (
    <span aria-live="polite">
      <Button
        size="slim"
        icon="link"
        accessibilityLabel={state === 'idle' ? t('files.copy.named', { name }) : label}
        onClick={copy}
      >
        {label}
      </Button>
    </span>
  );
}

/** The same in the row of a heading, as an icon alone. */
export function CopyIcon({ value, label }: { readonly value: string; readonly label: string }) {
  const t = useTranslate();
  const { state, copy } = useCopied(value);
  return (
    <>
      <Button
        variant="tertiary"
        icon={state === 'copied' ? 'check' : 'copy'}
        disabled={value === ''}
        accessibilityLabel={label}
        onClick={copy}
      />
      <span role="status" className={state === 'refused' ? undefined : 'df-visually-hidden'}>
        {state === 'idle' ? '' : t(`files.copy.${state}`)}
      </span>
    </>
  );
}
