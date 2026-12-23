'use client';

/**
 * Web · components/content/VideoChooser.tsx
 * The media library's picker, asked for one video, for a post's or a page's text.
 * Layer: web.
 */

import type { RichTextVideoPickerProps } from '@deservefirst/ui';

import { FilePicker } from '../FilePicker';

/** For the editor's `renderVideoPicker`. */
export const chooseVideo = ({ onSelect, onClose }: RichTextVideoPickerProps) => (
  <FilePicker open accept="video/*" onClose={onClose} onSelect={({ url, name }) => onSelect({ url, name })} />
);
