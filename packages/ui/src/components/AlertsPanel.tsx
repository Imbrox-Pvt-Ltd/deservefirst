'use client';

/**
 * UI · components/AlertsPanel.tsx
 * The bell, how many alerts nobody has seen, and the list it opens.
 *
 * An alert is something waiting in the store that a person can go to. Going to
 * one, or saying so, marks it read; the caller remembers which.
 * Layer: ui.
 */

import { useEffect, useId, useRef, useState } from 'react';

import { useTranslate } from '../i18n/provider';
import { Button } from '../kit/Button';
import { appLink } from './app-link';
import { Icon, type IconName } from './icons';

export interface FrameAlert {
  readonly id: string;
  /** Already in the reader's language, as is `body`. */
  readonly title: string;
  readonly body?: string;
  readonly path: string;
  readonly icon?: IconName;
  readonly read: boolean;
}

export function AlertsPanel({ alerts, below = false, onRead, onNavigate }: {
  readonly alerts: readonly FrameAlert[];
  /** Opens downwards, for the head of a page. */
  readonly below?: boolean;
  readonly onRead: (ids: readonly string[]) => void;
  readonly onNavigate: (path: string) => void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const unread = alerts.filter((alert) => !alert.read);
  const shown = unreadOnly ? unread : alerts;

  useEffect(() => {
    if (!open) return undefined;
    holder.current?.querySelector<HTMLElement>('.df-alerts__panel')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The drawer behind it listens for the same key, and stays open.
      event.stopPropagation();
      setOpen(false);
      holder.current?.querySelector<HTMLElement>('.df-bell')?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!holder.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="df-alerts" ref={holder}>
      <button
        type="button"
        className="df-bell"
        aria-label={
          unread.length > 0
            ? t('chrome.alerts.unread', { count: unread.length })
            : t('chrome.alerts')
        }
        title={t('chrome.alerts')}
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
      >
        <Icon name="bell" size={18} outline />
        {unread.length > 0 ? <span className="df-bell__count" aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span> : null}
      </button>

      {open ? (
        <div
          className={`df-alerts__panel${below ? ' df-alerts__panel--below' : ''}`}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className="df-alerts__head">
            <h2 id={titleId}>{t('chrome.alerts')}</h2>
            <Button
              variant="tertiary"
              icon="filter"
              pressed={unreadOnly}
              accessibilityLabel={t('chrome.alerts.unreadOnly')}
              onClick={() => setUnreadOnly((now) => !now)}
            />
            <Button
              variant="tertiary"
              icon="check"
              disabled={unread.length === 0}
              accessibilityLabel={t('chrome.alerts.readAll')}
              onClick={() => onRead(unread.map((alert) => alert.id))}
            />
          </div>
          {shown.length === 0 ? (
            <p className="df-alerts__none">
              {t(alerts.length === 0 ? 'chrome.alerts.none' : 'chrome.alerts.noneUnread')}
            </p>
          ) : (
            <ul>
              {shown.map((alert) => (
                <li key={alert.id}>
                  <a
                    className="df-alert"
                    {...appLink(alert.path, () => {
                      setOpen(false);
                      onRead([alert.id]);
                      onNavigate(alert.path);
                    })}
                  >
                    <Icon name={alert.icon ?? 'bell'} size={18} outline />
                    <span className="df-alert__words">
                      <span className="df-alert__title">{alert.title}</span>
                      {alert.body ? <span>{alert.body}</span> : null}
                    </span>
                    {alert.read ? null : <span className="df-alert__dot" role="img" aria-label={t('chrome.alerts.new')} />}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
