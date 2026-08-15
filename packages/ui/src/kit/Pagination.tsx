'use client';

/**
 * UI · kit/Pagination.tsx
 * Moving through a list, one page at a time.
 *
 * Previous and next only — never page numbers. The list is cursor-paginated
 * because rows are inserted and removed while somebody reads, and "page 7" of a
 * shifting list is not a stable place: the same number returns different rows a
 * minute later, and jumping to it requires counting everything before it.
 * Layer: ui.
 */

import { Button } from './Button';
import { InlineStack } from './Stack';
import { useTranslate } from '../i18n/provider';

export interface PaginationProps {
  readonly hasPrevious?: boolean;
  readonly hasNext?: boolean;
  readonly onPrevious?: () => void;
  readonly onNext?: () => void;
  /** Read out with the controls — "Page 2", "1–50 of 340". */
  readonly label?: string;
}

export function Pagination({ hasPrevious, hasNext, onPrevious, onNext, label }: PaginationProps) {
  /**
   * Three strings nobody sees (**B72-004**). The landmark name is how a screen
   * reader user jumps to these controls, and the two button names are the only
   * thing distinguishing `‹` from `›` — glyphs that are announced, if at all,
   * as punctuation.
   */
  const t = useTranslate();

  return (
    <nav aria-label={t('kit.pagination')}>
      <InlineStack gap="200" align="center">
        <Button
          size="slim"
          disabled={!hasPrevious}
          onClick={onPrevious}
          accessibilityLabel={t('kit.pagination.previous')}
        >
          ‹
        </Button>
        {label ? <span>{label}</span> : null}
        <Button size="slim" disabled={!hasNext} onClick={onNext} accessibilityLabel={t('kit.pagination.next')}>
          ›
        </Button>
      </InlineStack>
    </nav>
  );
}
