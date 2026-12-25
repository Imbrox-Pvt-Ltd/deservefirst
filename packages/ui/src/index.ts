/**
 * UI · index.ts
 * The shared design system: brand theme over Polaris, the four screen templates,
 * the Entity Toolkit panels, and the navigation model. A module author fills
 * these templates; they never design a screen from scratch (§8.3).
 * Layer: ui.
 */

export * from './primitives';
export * from './navigation';
export * from './components/icons';
export { appLink } from './components/app-link';
export { WindowPlaceContext, useWindowTitle } from './components/window-title';
export { StoreAvatar } from './components/StoreMenu';
export type { FrameAlert } from './components/AlertsPanel';
export type { SearchGroupOfHits } from './components/SearchDialog';
export * from './components/AdminFrame';
export * from './components/PartnerFrame';
export * from './components/DeveloperFrame';
export * from './components/StreamedContent';
export { EarlyInput } from './early-input/EarlyInput';
export * from './components/AuthShell';
export * from './components/UnavailableSection';
export * from './theme/tokens';
export * from './theme/color-scheme';
export * from './theme/ColorSchemeProvider';
export * from './templates/use-list-state';
export * from './templates/last-asked';
export * from './templates/own-views';
export * from './templates/ListScreen';
export * from './templates/DetailScreen';
export * from './templates/CreateScreen';
export * from './templates/SettingsScreen';
export * from './templates/toolkit-panels';
export * from './progress/PendingProvider';
export * from './progress/use-action';
export * from './components/TopProgress';
export * from './system/colors';
export * from './system/scales';

export * from './kit/RichTextEditor';
export * from './kit/RichTextView';

// The admin's translation path (§4.9.1) — catalogue, fallback chain, provider.
export * from './i18n';
