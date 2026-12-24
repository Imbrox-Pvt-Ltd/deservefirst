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
import { Banner, EmptyState, RADIUS, Spinner, Text, color, useLocale, useTranslate } from '@deservefirst/ui';

import { problemText } from '../../lib/theme-messages';
import type { Selection } from './types';

const LIMITS = Object.keys(FOLLOWED_REFERENCES) as ReferenceLimit[];

export interface PreviewTarget {
  readonly url: string | null;
  readonly needs: string | null;
  readonly previewable: boolean;
  /** Visitors cannot open the record shown: a draft, or a post still to come. */
  readonly hidden?: boolean;
}

/** One part of the page that cannot be shown, as the page reports it. */
interface PreviewProblem {
  readonly file: string;
  readonly line: number | null;
  readonly reason: string;
  readonly key: string;
  readonly params: Readonly<Record<string, string>>;
}

const PHONE_WIDTH = 390;

export function PreviewPane({
  preview,
  createUrl,
  revision,
  device,
  busy,
  selection,
  inspecting = true,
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
  /** Off, the page is only looked at: a click chooses nothing and nothing is outlined. */
  readonly inspecting?: boolean;
  readonly onPick: (sectionId: string, blockId: string | null) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const frame = useRef<HTMLIFrameElement>(null);
  const [cut, setCut] = useState<readonly ReferenceLimit[]>([]);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const chosen = useRef(selection);
  chosen.current = inspecting ? selection : null;

  /** Whether the page outlines something now. */
  const outlined = useRef(false);
  const point = useCallback(() => {
    if (!preview.url || (!chosen.current && !outlined.current)) return;
    outlined.current = chosen.current !== null;
    // Naming no section takes the outline away.
    const { sectionId, blockId } = chosen.current ?? { sectionId: '', blockId: null };
    frame.current?.contentWindow?.postMessage(
      { source: 'theme-editor', sectionId, blockId },
      new URL(preview.url).origin,
    );
  }, [preview.url]);

  useEffect(point, [point, inspecting, selection?.sectionId, selection?.blockId]);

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
        problems?: readonly PreviewProblem[];
      } | null;
      if (data?.source !== 'theme-preview') return;
      if (data.type === 'ready') {
        point();
        const reached = data.referencesCut;
        setCut(Array.isArray(reached) ? LIMITS.filter((limit) => reached.includes(limit)) : []);
        const told = (data.problems ?? []).map(({ file, line, reason, key, params }) =>
          problemText(t, { detail: reason, pointer: line === null ? file : `${file}:${line}`, reason: key, params }),
        );
        setProblems(told);
        // In place of each part, in the language of whoever is editing.
        if (preview.url && told.length > 0) {
          frame.current.contentWindow?.postMessage(
            { source: 'theme-editor', notices: told.map((what) => t('themes.editor.partBroken', { what })) },
            new URL(preview.url).origin,
          );
        }
      }
      if (data.type === 'select' && data.sectionId && inspecting) onPick(data.sectionId, data.blockId ?? null);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [inspecting, onPick, point, preview.url, t]);

  // The first page is drawn with the editor and may have reported before anything here listened.
  useEffect(() => {
    if (!preview.url) return;
    frame.current?.contentWindow?.postMessage({ source: 'theme-editor', type: 'ask' }, new URL(preview.url).origin);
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
      {problems.length > 0 ? (
        <div style={{ padding: '0 0 8px', maxHeight: 180, overflowY: 'auto' }}>
          <Banner tone="critical" title={t('themes.editor.partsBroken')}>
            {[...new Set(problems)].map((what) => (
              <Text as="p" variant="bodySm" breakWord key={what}>
                {what}
              </Text>
            ))}
          </Banner>
        </div>
      ) : null}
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
