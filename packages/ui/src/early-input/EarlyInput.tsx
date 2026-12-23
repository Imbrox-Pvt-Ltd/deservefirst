'use client';

/**
 * UI · early-input/EarlyInput.tsx
 * Keeps what is typed, ticked or filled in before the app is listening.
 *
 * Goes before everything else on the page: its script must run before there is a
 * field to type in, and its first effect must look at the fields before any
 * screen changes them.
 * Layer: ui.
 */

import { useEffect, useLayoutEffect } from 'react';

import { EARLY_INPUT_SCRIPT } from './early-input-script';
import { replay, settleRefilled } from './replay';

export function EarlyInput() {
  useLayoutEffect(() => {
    if (window.__dfEarly && !window.__dfEarly.ready) settleRefilled(window.__dfEarly);
  }, []);

  useEffect(() => {
    const early = window.__dfEarly;
    // After every screen's own effects, so each one is ready to hear it.
    if (early && !early.ready) queueMicrotask(() => replay(early));
  }, []);

  return <script dangerouslySetInnerHTML={{ __html: EARLY_INPUT_SCRIPT }} />;
}
