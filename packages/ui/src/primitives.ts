/**
 * UI · primitives.ts
 * The design system's component surface, re-exported so screens never import the
 * vendor package directly (§8.1).
 *
 * This is what makes "swapping the underlying components never changes the
 * screens" true rather than aspirational: every primitive a screen can reach is
 * listed here, so replacing or re-theming the library is a change to this
 * package alone. The competitor-names fitness rule enforces it — an import of
 * the vendor package anywhere outside packages/ui fails the build.
 * ELEVEN EXPORTS WERE REMOVED HERE and not replaced: Modal, Popover, ActionList,
 * Navigation, TopBar, Toast, DataTable, DropZone, Frame, EmptyState and
 * RadioButton. Every one had zero usages across every screen — this file had
 * been publishing an aspirational surface rather than a used one, and each
 * unused name was a component somebody would otherwise have had to reimplement
 * during the migration in ADR 0006. Add them back when a screen needs them,
 * built rather than re-exported.
 * Layer: ui.
 */

export {
  // Layout
  Page,
  Layout,
  Card,
  Box,
  BlockStack,
  InlineStack,
  InlineGrid,
  Divider,
  // Typography and status
  Text,
  Badge,
  Banner,
  Link,
  Tag,
  // Controls
  Button,
  ButtonGroup,
  Checkbox,
  Select,
  TextField,
  Spinner,
  // A real slider for a `range` setting. Drawing one as a text field would let
  // a merchant type a value off the schema's step, which the server refuses —
  // an error they would hit without understanding why.
  RangeSlider,
  // Reordering sections is the theme editor's central gesture.
  // Data
  IndexTable,
  IndexFilters,
  Pagination,
  EmptySearchResult,
  ResourceList,
  ResourceItem,
  // Overlays and chrome
  ContextualSaveBar,
  // Hooks
  useIndexResourceState,
  useSetIndexFiltersMode,
  useBreakpoints,
  AppProvider,
} from '@shopify/polaris';

export type {
  BannerProps,
  ButtonProps,
  IndexTableProps,
  SelectProps,
  TextFieldProps,
} from '@shopify/polaris';
