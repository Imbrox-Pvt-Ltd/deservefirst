'use client';

/**
 * Web · components/ThemeRenderProblems.tsx
 * Which theme file stopped a page from being shown.
 *
 * Visitors are told only to try again. The merchant is told where to look,
 * because the page comes back by itself once that file is fixed.
 * Layer: web.
 */

import { Banner, BlockStack, Text, useTranslate } from '@deservefirst/ui';

export interface ThemeRenderProblem {
  readonly themeId: string;
  readonly template: string;
  readonly where: string | null;
  readonly reason: 'time' | 'memory' | 'size' | 'crash';
  readonly at: string;
}

export function ThemeRenderProblems({
  problems,
  themes,
}: {
  readonly problems: readonly ThemeRenderProblem[];
  readonly themes: readonly { readonly id: string; readonly name: string }[];
}) {
  const t = useTranslate();
  if (problems.length === 0) return null;
  const nameOf = (id: string) => themes.find((theme) => theme.id === id)?.name ?? '';

  return (
    <Banner tone="critical" title={t('themes.stopped.title')}>
      <BlockStack gap="200">
        <Text as="p">{t('themes.stopped.body')}</Text>
        {problems.map((problem) => (
          <Text as="p" key={`${problem.themeId}|${problem.template}`} breakWord>
            {t(`themes.stopped.${problem.reason}`, {
              theme: nameOf(problem.themeId),
              template: problem.template,
            })}
            {problem.where ? ` ${t('themes.stopped.where', { where: problem.where })}` : ''}
          </Text>
        ))}
      </BlockStack>
    </Banner>
  );
}
