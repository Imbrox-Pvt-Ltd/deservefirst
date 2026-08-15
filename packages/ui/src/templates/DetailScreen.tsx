/**
 * UI · templates/DetailScreen.tsx
 * The detail template (§8.3): two-column form with a contextual save bar, plus
 * the toolkit panels an entity earns by declaration — tags, metafields, SEO,
 * translations and timeline. A module author fills sections; they never lay a
 * screen out from scratch.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

// Ours (ADR 0006). Imported from the kit directly rather than through
// primitives.ts, because this file IS inside the design system — going
// through the boundary from within it would be a cycle.
import { BlockStack, Card, ContextualSaveBar, InlineGrid, Layout, Page, Text } from '../primitives';

export interface DetailSection {
  readonly id: string;
  readonly title?: string;
  readonly content: ReactNode;
  /** Sidebar sections carry status, publishing and organisation. */
  readonly placement?: 'main' | 'aside';
}

export interface DetailScreenProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly backAction?: { onAction(): void };
  readonly sections: readonly DetailSection[];
  readonly dirty: boolean;
  readonly saving?: boolean;
  onSave(): void;
  onDiscard(): void;
  readonly secondaryActions?: readonly { label: string; onAction(): void; destructive?: boolean }[];
  /**
   * Slot-rendered extensions (§31.8). Another module may contribute a card here
   * without touching this screen's code, and the aggregate stays owned by its
   * module.
   */
  readonly slotContent?: Readonly<Record<string, ReactNode>>;
}

/**
 * Names the one editable form on a detail screen.
 *
 * A constant rather than a generated id: one detail screen renders at a time,
 * and the save bar has to name it from outside the form.
 */
const FORM_ID = 'detail-form';

export function DetailScreen({
  title,
  subtitle,
  backAction,
  sections,
  dirty,
  saving = false,
  onSave,
  onDiscard,
  secondaryActions = [],
  slotContent = {},
}: DetailScreenProps) {
  const main = sections.filter((section) => section.placement !== 'aside');
  const aside = sections.filter((section) => section.placement === 'aside');

  return (
    <>
      {dirty && (
        <ContextualSaveBar
          /**
           * No `message`, deliberately. The bar's own catalogue entry says this
           * in the reader's language; passing the English literal from here was
           * how a keyed component still printed English (**B73-004**).
           */
          saveAction={{ onAction: onSave, loading: saving, disabled: saving, formId: FORM_ID }}
          discardAction={{ onAction: onDiscard }}
        />
      )}

      <Page
        title={title}
        subtitle={subtitle}
        // Same reason: `Page` names its own back link, in French when the
        // reader is reading French.
        backAction={backAction ? { onAction: backAction.onAction } : undefined}
        secondaryActions={secondaryActions.map((action) => ({
          content: action.label,
          destructive: action.destructive,
          onAction: action.onAction,
        }))}
      >
        {/*
          * A real form, so Enter in a field saves.
          *
          * Every edit screen used to render its fields as loose inputs with the
          * only save control in a floating bar. Somebody who typed a new title
          * and pressed Enter — which is what people do — got nothing: no save,
          * no message, and a page that still showed their text, so they left
          * believing it was saved. Losing an edit silently is worse than
          * refusing it.
          *
          * Every button the kit renders is `type="button"` unless it asks to
          * submit, so wrapping the sections does not turn "Add option" into a
          * save. A textarea keeps its own Enter, which inserts a newline.
          */}
        <form
          id={FORM_ID}
          onSubmit={(event) => {
            event.preventDefault();
            // Nothing to save when nothing changed, and never twice at once.
            if (dirty && !saving) onSave();
          }}
        >
        <Layout>
          <Layout.Section>
            <BlockStack gap="400">
              {slotContent.header}
              {main.map((section) => (
                <Card key={section.id}>
                  <BlockStack gap="300">
                    {section.title && (
                      <Text as="h2" variant="headingMd">
                        {section.title}
                      </Text>
                    )}
                    {section.content}
                  </BlockStack>
                </Card>
              ))}
              {slotContent.tabs}
              {slotContent.footer}
            </BlockStack>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              {aside.map((section) => (
                <Card key={section.id}>
                  <BlockStack gap="300">
                    {section.title && (
                      <Text as="h2" variant="headingMd">
                        {section.title}
                      </Text>
                    )}
                    {section.content}
                  </BlockStack>
                </Card>
              ))}
              {slotContent.sidebar}
            </BlockStack>
          </Layout.Section>
        </Layout>
        </form>
      </Page>
    </>
  );
}

/** Two-up grid used inside sections for paired fields (price / compare-at). */
export function FieldPair({ children }: { children: ReactNode }) {
  return <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">{children}</InlineGrid>;
}
