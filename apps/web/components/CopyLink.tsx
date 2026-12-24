'use client';

/**
 * Web · components/CopyLink.tsx
 * Copies a file's address and says so, or says that the browser would not.
 * Layer: web.
 */

import { Button, useTranslate } from '@deservefirst/ui';
import { useEffect, useState } from 'react';

export function CopyLink({ url, name }: { readonly url: string; readonly name: string }) {
  const t = useTranslate();
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const label = t(state === 'idle' ? 'files.copy' : `files.copy.${state}`);
  return (
    <span aria-live="polite">
      <Button
        size="slim"
        icon="link"
        accessibilityLabel={state === 'idle' ? t('files.copy.named', { name }) : label}
        onClick={() => {
          // Absent on an insecure origin, where calling it would throw.
          if (!navigator.clipboard) return setState('refused');
          navigator.clipboard.writeText(url).then(
            () => setState('copied'),
            () => setState('refused'),
          );
        }}
      >
        {label}
      </Button>
    </span>
  );
}
