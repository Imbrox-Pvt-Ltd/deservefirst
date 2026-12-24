'use client';

/**
 * Web · components/theme-editor/PreviewPane.tsx
 * The store itself, rendered from the draft.
 *
 * A real page from the same engine a visitor gets, in a frame that can say
 * which section was clicked and be told which one to outline.
 * Layer: web.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { FOLLOWED_REFERENCES, type ReferenceLimit } from '@deservefirst/contracts';
import { EmptyState, RADIUS, Spinner, Text, color, useLocale, useTranslate } from '@deservefirst/ui';

import type { Selection } from './types';

const LIMITS = Object.keys(FOLLOWED_REFERENCES) as ReferenceLimit[];

export interface PreviewTarget {
  readonly url: string | null;
  readonly needs: string | null;
  readonly previewable: boolean;
  /** Visitors cannot open the record shown: a draft, or a post still to come. */
  readonly hidden?: boolean;
}

const PHONE_WIDTH = 390;

export function PreviewPane({
  preview,
  createUrl,
  revision,
  device,
  busy,
  selection,
  onPick,
}: {
  readonly preview: PreviewTarget;
  /** Where the first record of the missing kind is made, when that is here. */
  readonly createUrl: string | null;
  /** A new number loads the page again. */
  readonly revision: number;
  readonly device: 'desktop' | 'mobile';
  readonly busy: boolean;
  readonly selection: Selection | null;
  readonly onPick: (sectionId: string, blockId: string | null) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const frame = useRef<HTMLIFrameElement>(null);
  const [cut, setCut] = useState<readonly ReferenceLimit[]>([]);
  const chosen = useRef(selection);
  chosen.current = selection;

  const point = useCallback(() => {
    if (!preview.url || !chosen.current) return;
    const { sectionId, blockId } = chosen.current;
    frame.current?.contentWindow?.postMessage(
      { source: 'theme-editor', sectionId, blockId },
      new URL(preview.url).origin,
    );
  }, [preview.url]);

  useEffect(point, [point, selection?.sectionId, selection?.blockId]);

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      // Any page can post here; only the frame this component drew is believed.
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data as {
        source?: string;
        type?: string;
        sectionId?: string;
        blockId?: string | null;
        referencesCut?: unknown;
      } | null;
      if (data?.source !== 'theme-preview') return;
      if (data.type === 'ready') {
        point();
        const reached = data.referencesCut;
        setCut(Array.isArray(reached) ? LIMITS.filter((limit) => reached.includes(limit)) : []);
      }
      if (data.type === 'select' && data.sectionId) onPick(data.sectionId, data.blockId ?? null);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [onPick, point]);

  useEffect(() => {
    // The page may have said it is ready before this could hear it. The question holds nothing private.
    frame.current?.contentWindow?.postMessage({ source: 'theme-editor', type: 'ask' }, '*');
  }, [preview.url]);

  if (!preview.url) {
    return preview.needs ? (
      <EmptyState
        heading={t('themes.editor.needs.title')}
        description={t(`themes.editor.needs.${preview.needs}`)}
        action={createUrl ? { label: t('themes.editor.needs.create'), url: createUrl } : undefined}
      />
    ) : (
      <EmptyState
        heading={t('themes.editor.noPreview')}
        description={t('themes.editor.noPreviewBody')}
      />
    );
  }

  return (
    <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {preview.hidden ? (
        <p role="note" style={{ margin: 0, padding: '4px 4px 8px', textAlign: 'center' }}>
          <Text as="span" variant="bodySm">
            {t('themes.editor.hiddenSample')}
          </Text>
        </p>
      ) : null}
      <div role="status">
        {cut.length > 0 ? (
          <p style={{ margin: 0, padding: '4px 4px 8px', textAlign: 'center' }}>
            <Text as="span" variant="bodySm">
              {[
                t('themes.editor.referencesCut'),
                ...cut.map((limit) =>
                  t(`themes.editor.referencesCut.${limit}`, { max: FOLLOWED_REFERENCES[limit].toLocaleString(locale) }),
                ),
              ].join(' ')}
            </Text>
          </p>
        ) : null}
      </div>
      {busy ? (
        <div style={{ position: 'absolute', top: 12, insetInlineEnd: 12, zIndex: 2 }}>
          <Spinner accessibilityLabel={t('themes.editor.updatingPreview')} size="small" />
        </div>
      ) : null}
      <iframe
        ref={frame}
        key={revision}
        src={preview.url}
        title={t('themes.editor.preview')}
        style={{
          display: 'block',
          boxSizing: 'border-box',
          width: '100%',
          maxWidth: device === 'mobile' ? PHONE_WIDTH : undefined,
          flex: '1 1 0',
          minHeight: 0,
          margin: '0 auto',
          border: `1px solid ${color('border')}`,
          borderRadius: RADIUS['200'],
          background: '#fff',
        }}
        /**
         * `allow-same-origin` gives the frame its own origin's storage, which
         * themes read. The storefront is another origin, so it gives no access
         * to the admin.
         */
        sandbox="allow-scripts allow-forms allow-same-origin"
      />
    </div>
  );
}
