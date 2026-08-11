'use client';

/**
 * Web · components/PageSeoPanel.tsx
 * A page's search listing.
 *
 * The panel itself is `SeoEditorPanel`, shared with collections and blog posts
 * since Batch 43 (**B42-003**). What is left here is the one thing that is
 * genuinely a page's: which action saves it. The preview, the counters, the
 * blank handling and the re-seed from the response are the same code for every
 * entity, which is the point — this panel's argument has always been that a
 * preview and the thing it previews must be one implementation, and three
 * copies of it would have contradicted that.
 * Layer: web.
 */

import { savePageSeo } from '../app/actions/content';
import { SeoEditorPanel } from './SeoEditorPanel';
import type { PageSeoDto } from '../lib/types';

export interface PageSeoPanelProps {
  readonly handle: string;
  readonly pageId: string;
  readonly seo: PageSeoDto;
}

export function PageSeoPanel({ handle, pageId, seo }: PageSeoPanelProps) {
  return (
    <SeoEditorPanel
      seo={seo}
      untitled="Untitled page"
      save={(fields) => savePageSeo(handle, pageId, fields)}
    />
  );
}
