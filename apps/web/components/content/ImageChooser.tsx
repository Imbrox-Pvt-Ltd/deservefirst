'use client';

/**
 * Web · components/content/ImageChooser.tsx
 * The media library's picker, asked for one image, in the shape a form stores.
 * Layer: web.
 */

import type { PostImage } from '../../lib/content-admin';
import { FilePicker } from '../FilePicker';

export interface ImageChooserProps {
  readonly onSelect: (image: PostImage) => void;
  readonly onClose: () => void;
}

export function ImageChooser({ onSelect, onClose }: ImageChooserProps) {
  return (
    <FilePicker
      open
      accept="image/*"
      onClose={onClose}
      onSelect={({ id, url, alt }) => onSelect({ fileId: id, url, alt })}
    />
  );
}
