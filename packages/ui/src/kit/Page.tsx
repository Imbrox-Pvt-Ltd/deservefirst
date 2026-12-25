'use client';

/**
 * UI · kit/Page.tsx
 * The header and width of one admin screen.
 *
 * The `h1` lives here and nowhere else. One per document is what lets a screen
 * reader answer "where am I", and a title that each screen renders for itself
 * is how a page ends up with two or none.
 * Layer: ui.
 */

import { useContext, type ReactNode } from 'react';

import { Icon, type IconName } from '../components/icons';
import { SectionIcon } from '../components/section-icon';
import { useWindowTitle } from '../components/window-title';
import { useTranslate } from '../i18n/provider';
import { SPACE } from '../system/scales';
import { Button } from './Button';
import { Menu, type MenuAction } from './Menu';
import { InlineStack } from './Stack';
import { Text } from './Text';

/** A descriptor is a plain object; anything else is already a node. */
function isAction(value: unknown): value is PageAction {
  return typeof value === 'object' && value !== null && 'content' in value;
}

function renderAction(action: PageAction, variant: 'primary' | 'secondary', position = 0) {
  return (
    <Button
      // By place, not by label: a button that turns from Suspend into
      // Reactivate is the same button, and keeps the focus that is on it.
      key={position}
      variant={variant}
      tone={action.destructive ? 'critical' : undefined}
      icon={action.icon}
      url={action.url}
      external={action.external}
      formId={action.formId}
      disabled={action.disabled}
      loading={action.loading}
      onClick={action.onAction}
    >
      {action.content}
    </Button>
  );
}

export interface PageAction {
  readonly content: string;
  readonly onAction?: () => void;
  readonly url?: string;
  /** Leaves the admin, so it opens in a new tab. See `Button`. */
  readonly external?: boolean;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  /**
   * Marks an action that removes or cannot be undone. Rendered critical, so
   * "Delete" does not sit in the same grey as "Duplicate" — the one that ends
   * something should not look like the one that copies it.
   */
  readonly destructive?: boolean;
  /**
   * The form this action submits, when the fields live below the header.
   *
   * Without it the header button and the form are unrelated and Enter in a
   * field does nothing.
   */
  readonly formId?: string;
  readonly icon?: IconName;
}

export interface PageProps {
  readonly title?: string;
  /** What the browser tab says when it is not the title: Home greets, its tab says Home. */
  readonly windowTitle?: string;
  readonly subtitle?: string;
  /** Beside the title — a status badge for the thing being edited. */
  readonly titleMetadata?: ReactNode;
  /** A narrower measure, for a single column of prose or a short form. */
  readonly narrowWidth?: boolean;
  /** A labelled way back. Not a browser-back button — that already exists. */
  readonly backAction?: {
    readonly content?: string;
    readonly onAction?: () => void;
    readonly url?: string;
    /** The list above the one it leads back to, named first. */
    readonly above?: { readonly content: string; readonly url: string };
  };
  /**
   * Either a descriptor or rendered nodes.
   *
   * Descriptors exist because a screen usually wants to SAY what the action is
   * and let the page decide how a page-level action looks. Nodes stay allowed
   * for the screen that needs something the descriptor cannot express.
   */
  readonly primaryAction?: PageAction | ReactNode;
  readonly secondaryActions?: readonly PageAction[] | ReactNode;
  /**
   * The rest, behind one "More actions" button. On a phone the secondary
   * actions join them there and the button shows three dots.
   */
  readonly moreActions?: readonly PageAction[];
  /**
   * Widens to fill. Off by default: a line of body text past about 90
   * characters is measurably harder to track back from, and most admin screens
   * are text. Tables ask for it.
   *
   * It also says the page is a list: with a way back it keeps its own name in
   * the slim row, where a record puts its name large above its cards.
   */
  readonly fullWidth?: boolean;
  /**
   * The side column of a record's editor. It starts beside the title, so the
   * title belongs to the main column; on a phone it follows what is in it.
   */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

export function Page({
  title,
  windowTitle,
  subtitle,
  titleMetadata,
  narrowWidth,
  backAction,
  primaryAction,
  secondaryActions,
  moreActions = [],
  fullWidth,
  aside,
  children,
}: PageProps) {
  // The back link's word when the screen does not give it one — a FALLBACK,
  // which is a shape a sweep for `content="Back"` never sees (**B73-004**).
  const t = useTranslate();

  const icon = useContext(SectionIcon);
  useWindowTitle(windowTitle ?? title);
  const secondary = Array.isArray(secondaryActions) ? (secondaryActions as readonly PageAction[]) : [];
  const asItem = (action: PageAction): MenuAction => ({
    ...action,
    disabled: Boolean(action.disabled || action.loading),
  });
  // On a phone the title and its buttons do not fit beside each other, so there
  // the secondary ones move into the menu. The stylesheet shows one or the other.
  const folds = moreActions.length > 0 || secondary.length > 0;

  /** The class lets a frame set its own title scale: the partner's is smaller. */
  const heading = title ? (
    <InlineStack gap="200">
      <span className="df-page__title" style={{ overflowWrap: 'anywhere' }}>
        <Text as="h1" variant="headingXl">
          {title}
        </Text>
      </span>
      {titleMetadata}
    </InlineStack>
  ) : null;
  /** A list under another screen: back, and its own name, in one slim row. */
  const slim = Boolean(fullWidth && title);
  /** A record says only that there is more; a list has the room to say it in words. */
  const record = Boolean(backAction && !slim);
  const above = record ? backAction?.above : undefined;
  /** The arrow alone, because the names beside it are links of their own or the page's title. */
  const bare = slim || above !== undefined;
  const words = subtitle ? (
    <Text as="p" variant="bodyMd" tone="subdued">
      {subtitle}
    </Text>
  ) : null;

  /** What stands above the cards: a record's name, or the line under a list's. */
  const top = backAction && !slim && (heading || words) ? (
    <div className="df-page__heading">
      {heading}
      {words}
    </div>
  ) : words ? (
    <div className="df-page__sub">{words}</div>
  ) : null;

  return (
    /** Measure and padding come from the stylesheet so a frame can set its own. */
    <div className={`df-page${fullWidth ? ' df-page--full' : ''}${narrowWidth ? ' df-page--narrow' : ''}`}>
      {title || backAction || primaryAction || folds || secondaryActions ? (
        <div className="df-page__bar">
          <InlineStack align="space-between" gap="200">
            <div className="df-page__where">
              {backAction ? (
                <a
                  className="df-page__back"
                  aria-label={bare ? backAction.content ?? t('kit.back') : undefined}
                  title={bare ? backAction.content ?? t('kit.back') : undefined}
                  href={backAction.url ?? '#'}
                  onClick={
                    backAction.onAction
                      ? (event) => {
                          // Only intercept when there is a handler; otherwise the
                          // href is the real destination and should be followed.
                          if (!backAction.url) event.preventDefault();
                          backAction.onAction?.();
                        }
                      : undefined
                  }
                >
                  <span className="df-page__round"><Icon name="chevron-left" size={16} /></span>
                  {bare ? null : (
                    <>
                      {icon ? <Icon name={icon} size={18} outline /> : null}
                      <span className="df-page__crumb">{backAction.content ?? t('kit.back')}</span>
                    </>
                  )}
                </a>
              ) : null}
              {above ? (
                <>
                  {icon ? <Icon name={icon} size={18} outline /> : null}
                  <a className="df-page__crumb" href={above.url}>{above.content}</a>
                  <span className="df-page__slash" aria-hidden="true">/</span>
                  <a className="df-page__crumb" href={backAction?.url}>{backAction?.content}</a>
                </>
              ) : null}
              {backAction && !slim ? null : (
                <>
                  {icon ? <Icon name={icon} size={18} outline /> : null}
                  {heading}
                </>
              )}
            </div>

            {primaryAction || secondaryActions || folds ? (
              <div className={`df-page__actions${folds ? ' df-page__actions--menu' : ''}`}>
                <InlineStack gap="200">
                  {secondary.length > 0
                    ? secondary.map((action, position) => (
                        <span className="df-page__secondary" key={position}>
                          {renderAction(action, 'secondary', position)}
                        </span>
                      ))
                    : Array.isArray(secondaryActions) ? null : (secondaryActions as ReactNode)}
                  {folds ? (
                    <>
                      {moreActions.length > 0 ? (
                        <span className="df-page__more">
                          <Menu
                            label={t('kit.moreActions')}
                            {...(record ? { icon: 'more' as const, iconOnly: true } : {})}
                            align="end"
                            items={moreActions.map(asItem)}
                          />
                        </span>
                      ) : null}
                      <span className="df-page__overflow--phone">
                        <Menu label={t('kit.moreActions')} icon="more" iconOnly align="end" items={[...secondary, ...moreActions].map(asItem)} />
                      </span>
                    </>
                  ) : null}
                  {isAction(primaryAction)
                    ? renderAction(primaryAction, 'primary')
                    : (primaryAction as ReactNode)}
                </InlineStack>
              </div>
            ) : null}
          </InlineStack>
        </div>
      ) : null}

      <div className="df-page__body">
        {aside ? (
          <div className="df-layout df-page__columns">
            <div className="df-page__main">
              {top}
              {children}
            </div>
            <div className="df-layout__aside">{aside}</div>
          </div>
        ) : (
          <>
            {top}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
