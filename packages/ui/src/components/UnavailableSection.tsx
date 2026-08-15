'use client';

/**
 * UI · components/UnavailableSection.tsx
 * What a merchant sees when they open a section the reference admin has but this
 * install does not provide.
 *
 * The navigation deliberately shows the whole information architecture, so these
 * entries are reachable by design. The alternative to this screen is a 404,
 * which reads as "the application is broken" rather than "this part is not
 * installed" — a merchant cannot tell those apart, but they will report the
 * first one as a bug.
 *
 * Its three sentences were the last visible English in the design system, and
 * they hid the way the rest of **B73-004** did: not in an attribute, so no
 * sweep for `title=` or `aria-label=` ever looked at them (**B73-001**). The
 * section's own name and the module that would provide it are VALUES — one
 * comes from the rail, the other from a manifest — so they are interpolated,
 * never translated (**B67-003**).
 * Layer: ui.
 */

import { BlockStack, Box, Card, Page, Text } from '../primitives';
import { useTranslate } from '../i18n/provider';

export interface UnavailableSectionProps {
  readonly title: string;
  /** The module that would provide it, when one is planned. */
  readonly providedBy?: string;
}

export function UnavailableSection({ title, providedBy }: UnavailableSectionProps) {
  const t = useTranslate();

  /**
   * The module's name stays bold inside a translated sentence.
   *
   * French does not put it where English does, so the emphasis cannot be a
   * fixed position — the sentence is split around the value the catalogue
   * interpolated. When the value is absent from the result (a catalogue that
   * dropped `{module}`), the sentence still renders whole, unemphasised: a
   * missing `<b>` is a smaller failure than a missing sentence.
   */
  const sentence = providedBy ? t('kit.unavailable.providedBy', { module: providedBy }) : '';
  const at = providedBy ? sentence.indexOf(providedBy) : -1;

  return (
    <Page title={title}>
      <Card>
        <Box padding="600">
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">
              {t('kit.unavailable.heading', { title })}
            </Text>
            <Text as="p" tone="subdued">
              {t('kit.unavailable.body')}
            </Text>
            {providedBy ? (
              <Text as="p" tone="subdued">
                {at === -1 ? (
                  sentence
                ) : (
                  <>
                    {sentence.slice(0, at)}
                    <b>{providedBy}</b>
                    {sentence.slice(at + providedBy.length)}
                  </>
                )}
              </Text>
            ) : null}
          </BlockStack>
        </Box>
      </Card>
    </Page>
  );
}
