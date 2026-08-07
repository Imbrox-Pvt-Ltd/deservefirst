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

export interface PaginationProps {
  readonly hasPrevious?: boolean;
  readonly hasNext?: boolean;
  readonly onPrevious?: () => void;
  readonly onNext?: () => void;
  /** Read out with the controls — "Page 2", "1–50 of 340". */
  readonly label?: string;
}

export function Pagination({ hasPrevious, hasNext, onPrevious, onNext, label }: PaginationProps) {
  return (
    <nav aria-label="Pagination">
      <InlineStack gap="200" align="center">
        <Button
          size="slim"
          disabled={!hasPrevious}
          onClick={onPrevious}
          accessibilityLabel="Previous page"
        >
          ‹
        </Button>
        {label ? <span>{label}</span> : null}
        <Button size="slim" disabled={!hasNext} onClick={onNext} accessibilityLabel="Next page">
          ›
        </Button>
      </InlineStack>
    </nav>
  );
}
