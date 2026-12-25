/**
 * Web · lib/content-type-at.ts
 * The content type an address names, by its key or by its id.
 * Layer: web/lib (server).
 */

import { apiFetch } from './api';
import type { MetaobjectDefinitionDto } from './types';

export const contentTypeAt = async (key: string): Promise<MetaobjectDefinitionDto> =>
  (await apiFetch<MetaobjectDefinitionDto>(`/content/metaobject-definitions/${encodeURIComponent(key)}/detail`)).data;
