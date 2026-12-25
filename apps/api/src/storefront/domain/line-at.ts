/**
 * Storefront · domain/line-at.ts
 * Which line a place in a text is on.
 *
 * Counting from the start for every place asked about costs the square of the
 * text: 1 MB of small tags kept the process busy for fifteen seconds.
 * Layer: domain (pure).
 */

/** Reads the text once, at the first question. Lines count from 1. */
export function lineFinder(source: string): (index: number) => number {
  let breaks: number[] | null = null;
  return (index) => {
    if (breaks === null) {
      breaks = [];
      for (let at = source.indexOf('\n'); at !== -1; at = source.indexOf('\n', at + 1)) breaks.push(at);
    }
    let low = 0;
    let high = breaks.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (breaks[middle]! < index) low = middle + 1;
      else high = middle;
    }
    return low + 1;
  };
}
