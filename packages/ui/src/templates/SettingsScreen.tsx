/**
 * UI · templates/SettingsScreen.tsx
 * The settings template. Rendered as a full-screen overlay above the admin — the
 * page behind stays mounted and closing returns to it — while still owning a
 * real, deep-linkable URL (§8.5). Copied from the reference product's behaviour,
 * which is our own modals-as-routes rule already validated in production.
 * Layer: ui.
 */

import { BlockStack, Button, Box, Card, InlineStack, Layout, Page, Text } from '../primitives';
import { TextField } from '../kit/TextField';

import { useEffect, useState, type ReactNode } from 'react';


import { SETTINGS_NAV, SETTINGS_ORG_NAV, type SettingsNavRow } from '../navigation';
import { appLink } from '../components/app-link';
import { Icon, isIconName } from '../components/icons';
import { useTranslate } from '../i18n/provider';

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
  /** Rows with nothing behind them for this store or this person. */
  readonly hiddenSections?: readonly string[];
  readonly children: ReactNode;
  /** The address of a section, so its row can be opened in a tab of its own. */
  sectionHref(sectionId: string): string;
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
  hiddenSections = [],
  children,
  sectionHref,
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
  /** On a narrow screen the rail stands in front of the section until asked for. */
  const [choosing, setChoosing] = useState(false);
  useEffect(() => setChoosing(false), [activeSection]);
  const term = filter.trim().toLowerCase();

  /**
   * The rail's words, and then the search over them (**B70-004**).
   *
   * The order matters and is the part that is easy to get wrong: filtering on
   * the DECLARED English while displaying the translation would give a French
   * operator a rail that answers to words it does not show — typing "Général"
   * would find nothing and typing "General" would find a row labelled
   * "Général". So the label is resolved first and the search reads what the
   * reader can actually see.
   */
  const t = useTranslate();
  const words = (row: SettingsNavRow) => (row.labelKey ? t(row.labelKey) : row.label);
  const matches = (label: string) => term === '' || label.toLowerCase().includes(term);
  const shown = (row: SettingsNavRow) => !hiddenSections.includes(row.id) && matches(words(row));
  const sections = SETTINGS_NAV.filter(shown);
  const organizationRows = SETTINGS_ORG_NAV.filter(shown);

  return (
    <Page fullWidth title={title} backAction={{ content: t('chrome.close'), onAction: onClose }}>
      <Layout>
        <Layout.Section variant="oneThird">
          <div className="df-settings__all">
            <Button fullWidth pressed={choosing} onClick={() => setChoosing(!choosing)}>
              {t('chrome.allSettings')}
            </Button>
          </div>
          <div className={choosing ? 'df-settings__rail df-settings__rail--open' : 'df-settings__rail'}>
          <Card>
            <BlockStack gap="300">
              {/* Organisation scope sits above the store, as in the reference. */}
              <Box paddingBlockEnd="200">
                <Text as="p" variant="headingSm">
                  {organizationName}
                </Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {/*
                    * The noun is chosen here and interpolated, which is the
                    * convention this catalogue already uses for lists
                    * (`list.empty` takes a `{plural}`). It is not a plural
                    * ENGINE — nobody has decided this platform needs one — but
                    * it does mean "1 boutique" and "3 boutiques" are both the
                    * catalogue's words rather than the template's.
                    */}
                  {t('chrome.storeCount', {
                    count: storeCount,
                    plural: storeCount === 1 ? t('chrome.store') : t('chrome.stores'),
                  })}
                </Text>
              </Box>

              <Box paddingBlockEnd="100">
                <TextField
                  label={t('chrome.searchSettings')}
                  labelHidden
                  placeholder={t('chrome.search')}
                  autoComplete="off"
                  value={filter}
                  onChange={setFilter}
                />
              </Box>

              {organizationRows.map((entry) => (
                <SettingsNavItem
                  key={entry.id}
                  label={words(entry)}
                  icon={entry.icon}
                  active={activeSection === entry.id}
                  href={sectionHref(entry.id)}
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
                  label={words(section)}
                  icon={section.icon}
                  active={activeSection === section.id}
                  href={sectionHref(section.id)}
                  onClick={() => onNavigate(section.id)}
                />
              ))}

              {/*
                * "Nothing matches" has to agree with what is on screen.
                * This asked whether the literal word "Organization" matched,
                * which stopped being the same question the moment the org rows
                * could be shown in another language — so a French operator
                * could see a visible row above this line and be told nothing
                * matched. It now asks the rows themselves.
                */}
              {term !== '' &&
              sections.length === 0 &&
              organizationRows.length === 0 ? (
                <Box padding="200">
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('chrome.noSettingsMatch', { filter })}
                  </Text>
                </Box>
              ) : null}
            </BlockStack>
          </Card>
          </div>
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
  href,
  onClick,
}: {
  label: string;
  /** Named from the kit's own set; an unknown name draws nothing. */
  icon?: string;
  active: boolean;
  href: string;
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
        <a
          {...appLink(href, onClick)}
          /**
           * The selected row said so with a background and a font weight and
           * nothing else — so a screen reader announced nineteen identical
           * links, and no test could ask which section was open.
           */
          aria-current={active ? 'page' : undefined}
          style={{ color: 'inherit', textDecoration: 'none', width: '100%' }}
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
        </a>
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
