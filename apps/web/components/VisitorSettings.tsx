'use client';

/**
 * Web · components/VisitorSettings.tsx
 * Which screen of Customer privacy or Customer events is open.
 * Layer: web.
 */

import type { VisitorSettings as Settings } from '../lib/visitor-settings';
import { CustomerEvents, PixelEditor } from './CustomerEvents';
import { BannerSettings, OptOutSettings, PrivacySettings } from './PrivacySettings';

export function VisitorSettings({ handle, settings, canManage, onGo }: {
  readonly handle: string;
  readonly settings: Settings;
  readonly canManage: boolean;
  onGo?(href: string): void;
}) {
  const { page, privacy, pixels, policyWritten, canChangePixels } = settings;
  switch (page.kind) {
    case 'privacy':
      return <PrivacySettings handle={handle} privacy={privacy} policyWritten={policyWritten} onGo={onGo} />;
    case 'consent-banner':
      return <BannerSettings handle={handle} privacy={privacy} canManage={canManage} />;
    case 'dns':
      return <OptOutSettings handle={handle} privacy={privacy} canManage={canManage} />;
    case 'events':
      return <CustomerEvents handle={handle} pixels={pixels} canChange={canChangePixels} onGo={onGo} />;
    case 'pixel': {
      const pixel = pixels.find(({ id }) => id === page.id);
      return pixel
        ? <PixelEditor key={pixel.id} handle={handle} pixel={pixel} banner={privacy.banner} canChange={canChangePixels} onGo={onGo} />
        : null;
    }
  }
}
