/**
 * Web · app/platform/explorer/page.tsx
 * The API explorer, on the operator surface.
 * A failed read is an error here, never an explorer with nothing in it.
 * Layer: web.
 */

import { ApiExplorer, type ApiOperation } from '../../../components/ApiExplorer';
import { PlatformLoadError } from '../../../components/platform/PlatformLoadError';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../lib/api';
import { keepOpen } from '../../../lib/keep-open';

interface OpenApiDocument {
  readonly paths: Record<string, Record<string, {
    summary?: string;
    tags?: string[];
    security?: { permission?: string[] }[];
  }>>;
}

export default adminScreen('/platform/explorer', keepOpen(async function ApiExplorerPage() {
  let operations: ApiOperation[];

  try {
    // The generated document, served by the API rather than re-derived here —
    // an explorer describing a different API from the reference would be worse
    // than no explorer.
    const response = await apiFetch<OpenApiDocument>('/platform/api-reference');

    operations = Object.entries(response.data.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, operation]) => ({
        method: method.toUpperCase(),
        path,
        summary: operation.summary ?? '',
        permission: operation.security?.[0]?.permission?.[0] ?? null,
        tag: operation.tags?.[0] ?? 'platform',
      })),
    );
  } catch (error) {
    return (
      <PlatformLoadError
        titleKey="page.apiExplorer"
        resourceKey="platform.resource.reference"
        error={refusal(error)}
      />
    );
  }

  return <ApiExplorer operations={operations} />;
}));
