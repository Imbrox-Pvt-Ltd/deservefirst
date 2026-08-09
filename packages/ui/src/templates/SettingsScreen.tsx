/**
 * UI · templates/SettingsScreen.tsx
 * The settings template. Rendered as a full-screen overlay above the admin — the
 * page behind stays mounted and closing returns to it — while still owning a
 * real, deep-linkable URL (§8.5). Copied from the reference product's behaviour,
 * which is our own modals-as-routes rule already validated in production.
 * Layer: ui.
 */

import { BlockStack, Box, Card, InlineStack, Layout, Page, Text } from '../primitives';
import { TextField } from '../kit/TextField';

import { useState, type ReactNode } from 'react';


import { SETTINGS_NAV, SETTINGS_ORG_NAV } from '../navigation';
import { Icon, isIconName } from '../components/icons';

export interface SettingsScreenProps {
  readonly activeSection: string;
  readonly title: string;
  readonly storeName: string;
  readonly storeCount: number;
  readonly organizationName: string;
  /**
   * The address this store answers on, under the store's name in the rail.
   *
   * The reference shows it because an operator with four stores open in four
   * tabs identifies them by domain, not by a name they may have given two of
   * them.
   */
  readonly storeDomain?: string;
  readonly children: ReactNode;
  onNavigate(sectionId: string): void;
  onClose(): void;
}

export function SettingsScreen({
  activeSection,
  title,
  storeName,
  storeCount,
  organizationName,
  storeDomain,
  children,
  onNavigate,
  onClose,
}: SettingsScreenProps) {
  /**
   * Filtering the rail, which the reference offers and nineteen rows need.
   *
   * Local state rather than the URL: this is a way of finding a row, not a view
   * worth linking to, and putting it in the address would make every settings
   * link somebody shares carry somebody else's half-typed search.
   */
  const [filter, setFilter] = useState('');
  const term = filter.trim().toLowerCase();
  const matches = (label: string) => term === '' || label.toLowerCase().includes(term);
  const sections = SETTINGS_NAV.filter((section) => matches(section.label));

  return (
    <Page fullWidth title={title} backAction={{ content: 'Close', onAction: onClose }}>
      <Layout>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="300">
              {/* Organisation scope sits above the store, as in the reference. */}
              <Box paddingBlockEnd="200">
                <Text as="p" variant="headingSm">
                  {organizationName}
                </Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {storeCount} {storeCount === 1 ? 'store' : 'stores'}
                </Text>
              </Box>

              <Box paddingBlockEnd="100">
                <TextField
                  label="Search settings"
                  labelHidden
                  placeholder="Search"
                  autoComplete="off"
                  value={filter}
                  onChange={setFilter}
                />
              </Box>

              {SETTINGS_ORG_NAV.filter((entry) => matches(entry.label)).map((entry) => (
                <SettingsNavItem
                  key={entry.id}
                  label={entry.label}
                  icon={entry.icon}
                  active={activeSection === entry.id}
                  onClick={() => onNavigate(entry.id)}
                />
              ))}

              <Box paddingBlockStart="300" paddingBlockEnd="200">
                <Text as="p" variant="headingSm">
                  {storeName}
                </Text>
                {storeDomain ? (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {storeDomain}
                  </Text>
                ) : null}
              </Box>

              {sections.map((section) => (
                <SettingsNavItem
                  key={section.id}
                  label={section.label}
                  icon={section.icon}
                  active={activeSection === section.id}
                  onClick={() => onNavigate(section.id)}
                />
              ))}

              {term !== '' && sections.length === 0 && !matches('Organization') ? (
                <Box padding="200">
                  <Text as="p" tone="subdued" variant="bodySm">
                    No settings match &ldquo;{filter}&rdquo;.
                  </Text>
                </Box>
              ) : null}
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <BlockStack gap="400">{children}</BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

function SettingsNavItem({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  /** Named from the kit's own set; an unknown name draws nothing. */
  icon?: string;
  active: boolean;
  onClick(): void;
}) {
  return (
    <Box
      as="div"
      padding="200"
      borderRadius="200"
      background={active ? 'surfaceSelected' : undefined}
    >
      <InlineStack align="start">
        <button
          type="button"
          onClick={onClick}
          /**
           * The selected row said so with a background and a font weight and
           * nothing else — so a screen reader announced nineteen identical
           * buttons, and no test could ask which section was open.
           */
          aria-current={active ? 'page' : undefined}
          style={{ all: 'unset', cursor: 'pointer', width: '100%' }}
        >
          <InlineStack gap="200" blockAlign="center" wrap={false}>
            {/**
              * The glyph is decorative — `Icon` marks it `aria-hidden`, and the
              * label beside it is what a screen reader reads. An unknown name
              * renders nothing rather than a broken box, so a row can be added
              * before its icon is drawn.
              */}
            {icon && isIconName(icon) ? <Icon name={icon} size={18} /> : null}
            <Text as="span" variant="bodyMd" fontWeight={active ? 'semibold' : 'regular'}>
              {label}
            </Text>
          </InlineStack>
        </button>
      </InlineStack>
    </Box>
  );
}

/** A settings card generated from a module's declared settings schema (§31.9). */
export function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <BlockStack gap="300">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {title}
          </Text>
          {description && (
            <Text as="p" tone="subdued" variant="bodySm">
              {description}
            </Text>
          )}
        </BlockStack>
        {children}
      </BlockStack>
    </Card>
  );
}
