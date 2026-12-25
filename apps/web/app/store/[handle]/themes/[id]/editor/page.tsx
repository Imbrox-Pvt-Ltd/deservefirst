/**
 * Web · app/store/[handle]/themes/[id]/editor/page.tsx
 * The theme editor.
 *
 * Reads the template, the header and footer around it, and the theme settings,
 * then hands them to the client editor. The theme, template and sample record
 * live in the URL (§24), so a link opens the same thing for a colleague. The
 * theme `current` is the published one.
 * Layer: web.
 */

import { ErrorState } from '../../../../../../components/ErrorState';
import type { PreviewTarget } from '../../../../../../components/theme-editor/PreviewPane';
import { ThemeEditor } from '../../../../../../components/theme-editor/ThemeEditor';
import type {
  AddableSection,
  EditorSection,
  OpenDocument,
  Schemas,
} from '../../../../../../components/theme-editor/types';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../../lib/api';
import { keepOpen } from '../../../../../../lib/keep-open';
import { readerLocale } from '../../../../../../lib/reader-locale';
import { readStoreAccess } from '../../../../../../lib/store-access';
import { readTemplatePath } from '../../../../../../lib/theme-messages';

interface EditorPayload {
  readonly themeId: string;
  readonly themeName: string;
  readonly live: boolean;
  readonly editable: boolean;
  readonly groups: readonly {
    readonly path: string;
    readonly name: string;
    readonly type: string;
  }[];
  readonly themeSettingsPath: string;
  readonly templatePath: string;
  readonly templates: readonly string[];
  readonly sections: readonly EditorSection[];
  readonly version: number;
  readonly schemas: Schemas;
  readonly addable: readonly AddableSection[];
  /** `contentType` is the type of the entry that is shown, by its key. */
  readonly preview: PreviewTarget & { readonly contentType?: string | null };
  readonly unusable: readonly { readonly type: string }[];
  readonly unsaved: readonly string[];
}

/** Template kinds that show one record, and so can be previewed with another. */
const SAMPLE_TYPES: Readonly<Record<string, string>> = {
  product: 'product',
  collection: 'collection',
  page: 'page',
  blog: 'blog',
  article: 'article',
  metaobject: 'entry',
  'metaobject-list': 'content_type',
};

/** The content type a template is for alone: `templates/metaobject/recipe.json`. */
const ownTypeOf = (path: string): string | null => /^templates\/metaobject(?:-list)?\/([^./]+)/.exec(path)?.[1] ?? null;

export default adminScreen('/store/:handle/themes/:id/editor', keepOpen(async function ThemeEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { handle, id } = await params;
  const query = await searchParams;
  const locale = await readerLocale();

  const read = async (theme?: string, template?: string, resource?: string) => {
    const search = new URLSearchParams({ locale });
    if (theme) search.set('theme', theme);
    if (template) search.set('template', template);
    if (resource) search.set('resource', resource);
    return (await apiFetch<EditorPayload>(`/storefront/editor?${search.toString()}`)).data;
  };
  const opened = (
    { templatePath: path, sections, version, schemas, addable }: EditorPayload,
    kind: OpenDocument['kind'],
    name = '',
  ): OpenDocument => ({ path, name, kind, sections, version, schemas, addable });

  try {
    const main = await read(id === 'current' ? undefined : id, query.template, query.resource);
    const [access, settings, ...groups] = await Promise.all([
      main.live ? null : readStoreAccess(),
      read(main.themeId, main.themeSettingsPath),
      ...main.groups.map((group) => read(main.themeId, group.path)),
    ]);
    const around = (above: boolean) =>
      main.groups.flatMap((group, index) =>
        (group.type === 'header') === above ? [opened(groups[index]!, 'group', group.name)] : [],
      );
    const { type } = readTemplatePath(main.templatePath);
    const ownType = ownTypeOf(main.templatePath);
    // The list of one type is that list: there is nothing else to see it with.
    const sampleType = type === 'metaobject-list' && ownType ? null : (SAMPLE_TYPES[type] ?? null);

    return (
      <ThemeEditor
        // Another template or sample is another page: nothing carries over.
        key={`${main.themeId}|${main.templatePath}|${query.resource ?? ''}`}
        storeHandle={handle}
        themeId={main.themeId}
        themeName={main.themeName}
        live={main.live}
        editable={main.editable}
        templatePath={main.templatePath}
        templates={main.templates}
        documents={[
          ...around(true),
          ...(main.editable ? [opened(main, 'template')] : []),
          ...around(false),
          opened(settings, 'settings'),
        ]}
        preview={main.preview}
        sampleType={sampleType}
        sample={query.resource ?? null}
        sampleFrom={type === 'metaobject' && ownType ? { of: ownType } : undefined}
        about={{
          record: type === 'metaobject' ? 'entry' : ['article', 'page', 'blog'].includes(type) ? type : null,
          contentType: ownType ?? main.preview.contentType ?? null,
        }}
        unusable={main.unusable}
        unsaved={main.unsaved}
        audience={access?.state === 'private' ? (access.hasPassword ? 'invited' : 'nobody') : null}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.themeEditor"
        title="themes.editor.openFailed"
        {...refusal(error)}
        hint="error.hint.noPublishedTheme"
        backUrl={`/store/${handle}/themes`}
      />
    );
  }
}, async ({ searchParams }) => {
  // Another template or sample is another page here too.
  const { theme = '', template = '', resource = '' } = await searchParams;
  return [theme, template, resource].join('|');
}));
