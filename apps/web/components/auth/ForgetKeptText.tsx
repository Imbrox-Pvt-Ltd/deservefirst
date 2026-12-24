'use client';

/**
 * Web · components/auth/ForgetKeptText.tsx
 * After /logout: what was kept on this device is deleted by the next screen.
 * Layer: web.
 */

import { useEffect } from 'react';

import { forgetDraftsAfterSignOut } from '../../lib/device-drafts';

export function ForgetKeptText() {
  useEffect(forgetDraftsAfterSignOut, []);
  return null;
}
