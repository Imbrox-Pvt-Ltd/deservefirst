/**
 * UI · components/section-icon.ts
 * The icon of the section somebody is in, from the frame to the page header.
 *
 * The frame knows which row of the navigation is the present one; the header
 * draws its icon beside the title. Null outside a frame that says so.
 * Layer: ui.
 */

import { createContext } from 'react';

import type { IconName } from './icons';

export const SectionIcon = createContext<IconName | null>(null);
