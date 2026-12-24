/**
 * Storefront · engine/index.ts
 * The engine's public surface.
 *
 * Callers import from here and get an interface; they never see liquidjs. That
 * is the whole point of the directory, and `no-direct-liquid` in the fitness
 * suite is what keeps it true.
 * Layer: engine.
 */

export {
  createThemeEngine,
  clearThemeEngines,
  themeEngineStats,
  RenderBudgetExhausted,
  RenderCeilingExceeded,
  RenderAllocationRefused,
  type EngineOptions,
} from './liquid';
export { defaultContext, type MoneyFormats, type RenderContext } from './context';
export type { FilterArgs, FilterDefinition, FilterGroup, ThemeEngine } from './types';
export { FILTER_GROUPS, allFilters, handleize } from './filters';
export { imageUrl } from './filters/url';
export { layoutAskedOf } from './tags';
export { compatMap } from './compat';
export { problemOf } from './liquid';
export { attributes, escapeHtml, isSafeAttribute, safeUrl } from './markup';
export { ColorValue, resolveColorSettings } from '../domain/color-value';
