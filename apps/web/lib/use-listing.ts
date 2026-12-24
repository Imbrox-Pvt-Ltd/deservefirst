/**
 * Web · lib/use-listing.ts
 * Whether an editor knows what its record's search listing says.
 *
 * All of the listing is saved together. On a form that opened without it, one
 * typed title would have stored an empty description over the real one, so
 * nothing of it is shown, changed or sent until it has been read.
 * Layer: web/lib.
 */

import { useState } from 'react';

import { listingForm, type ListingForm } from './content-admin';
import type { PageSeoDto } from './types';

/** `given` is null when it could not be read. `put` places it in the form, and in what the form was. */
export function useListing(isNew: boolean, given: PageSeoDto | null | undefined, put: (listing: ListingForm) => void) {
  const [known, setKnown] = useState(isNew || given !== null);
  return {
    known,
    take: (seo: PageSeoDto) => {
      put(listingForm(seo));
      setKnown(true);
    },
  };
}
