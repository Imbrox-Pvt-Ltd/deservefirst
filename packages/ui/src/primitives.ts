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
 * RadioButton. EmptyState and Modal are back, BUILT — the theme editor needed
 * an empty state to explain an absent preview, and bulk archive needed a
 * confirmation. That is the condition this note set.
 * Every one had zero usages across every screen — this file had
 * been publishing an aspirational surface rather than a used one, and each
 * unused name was a component somebody would otherwise have had to reimplement
 * during the migration in ADR 0006. Add them back when a screen needs them,
 * built rather than re-exported.
 * Layer: ui.
 */



/**
 * OURS, from ./kit. Nine components carrying most of the product's usage,
 * re-exported through this same boundary so no screen changed when they were
 * swapped — which is the whole reason the boundary exists (ADR 0006).
 */
export { Text } from './kit/Text';
export { Box } from './kit/Box';
export { BlockStack, InlineStack, InlineGrid } from './kit/Stack';
export { Card } from './kit/Card';
export { Badge } from './kit/Badge';
export { Banner } from './kit/Banner';
export { Button } from './kit/Button';
export { TextField } from './kit/TextField';
export { EmptyState } from './kit/EmptyState';
export { Menu } from './kit/Menu';
export { Modal } from './kit/Modal';
export { toast, ToastHost } from './kit/Toast';
export { PasswordStrength } from './kit/PasswordStrength';
export { assessPassword } from './kit/password-strength';
export { Link } from './kit/Link';
export { Divider } from './kit/Divider';
export { SkeletonPage } from './kit/Skeleton';
export { Spinner } from './kit/Spinner';
export { Tag } from './kit/Tag';
export { Select } from './kit/Select';
export { Checkbox } from './kit/Checkbox';
export { Switch } from './kit/Switch';
export { Page } from './kit/Page';
export { Layout } from './kit/Layout';
export { ButtonGroup } from './kit/ButtonGroup';
export { IndexTable } from './kit/IndexTable';
export { IndexFilters } from './kit/IndexFilters';
export { Pagination } from './kit/Pagination';
export { StartArt } from './kit/StartArt';
export { EmptySearchResult } from './kit/EmptySearchResult';
export { ContextualSaveBar } from './kit/ContextualSaveBar';
export { useIndexResourceState } from './kit/use-index-resource-state';
export { ResourceList, ResourceItem } from './kit/ResourceList';
export { RangeSlider } from './kit/RangeSlider';

export type { TextProps, TextTone } from './kit/Text';
export type { BoxProps, BoxBackground } from './kit/Box';
export type { StackProps, InlineStackProps, InlineGridProps } from './kit/Stack';
export type { CardProps } from './kit/Card';
export type { BadgeProps, BadgeTone } from './kit/Badge';
export type { BannerProps, BannerTone } from './kit/Banner';
export type { ButtonProps, ButtonVariant } from './kit/Button';
export type { TextFieldProps } from './kit/TextField';
export type { EmptyStateProps } from './kit/EmptyState';
export type { MenuProps, MenuAction } from './kit/Menu';
export type { FilterAction } from './kit/IndexFilters';
export type { ColumnPickerProps } from './kit/ColumnPicker';
export type { ToastOptions } from './kit/Toast';
export type { ModalProps, ModalAction } from './kit/Modal';
export type { PasswordStrengthProps } from './kit/PasswordStrength';
export type { StrengthLevel, Assessment } from './kit/password-strength';
export type { LinkProps } from './kit/Link';
export type { SelectProps, SelectOption, SelectGroup } from './kit/Select';
export type { CheckboxProps } from './kit/Checkbox';
export type { SwitchProps } from './kit/Switch';
export type { PageProps, PageAction } from './kit/Page';
export type { LayoutProps, LayoutSectionProps } from './kit/Layout';
export type { TagProps } from './kit/Tag';
export type { SpinnerProps } from './kit/Spinner';
export type { IndexTableProps, IndexTableHeading, IndexTableBulkAction } from './kit/IndexTable';
export type { IndexFiltersProps, AppliedFilter } from './kit/IndexFilters';
export type { StartArtProps } from './kit/StartArt';
export type { PaginationProps } from './kit/Pagination';
export type { ContextualSaveBarProps } from './kit/ContextualSaveBar';
