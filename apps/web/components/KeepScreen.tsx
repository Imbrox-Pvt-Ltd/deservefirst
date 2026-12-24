'use client';

/**
 * Web · components/KeepScreen.tsx
 * A screen that is drawn again while nobody can say who is asking stays.
 *
 * The server draws an open page again after an upload, a save beside the form or
 * a refresh. If that one read found the API busy, an error took the place of the
 * form, and of everything typed in it. Here the screen of a moment ago remains,
 * with a line above it. A first visit has nothing to keep and gets the error.
 *
 * It grants nothing: what is shown was already allowed and on the screen, and
 * the API judges every write by itself. Signed out, not allowed and
 * not found are answers, and they replace the screen as before.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react';

import { Banner, useTranslate } from '@deservefirst/ui';

import { OpenedElsewhere } from './OpenedElsewhere';

/** The frame and the page in it are both kept screens; one line says it for both. */
const Said = createContext(false);

export function KeepScreen({ screen, instead, refused = false, elsewhere, rights }: {
  /** Left out when it could not be drawn. */
  readonly screen?: ReactNode;
  /** What a first visit gets then. */
  readonly instead?: ReactNode;
  /** The API did answer, and said no: nothing is kept. */
  readonly refused?: boolean;
  /** Another tab opened another store; this is the one the screen belongs to. */
  readonly elsewhere?: { readonly id: string; readonly name: string };
  /** What this person may change here, when the session said it: a right that is gone counts at once. */
  readonly rights?: readonly string[];
}) {
  const [kept, setKept] = useState(screen);
  if (screen && screen !== kept) setKept(screen);
  if (refused && kept) setKept(undefined);
  const may = rights?.join(' ');
  const [had, setHad] = useState(may);
  if (screen && may !== had) setHad(may);
  const lost = !screen && rights !== undefined && Boolean(had?.split(' ').some((right) => right && !rights.includes(right)));
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const said = useContext(Said);
  const old = !screen && !refused && !lost && Boolean(kept);

  return (
    <Said value={said || old}>
      {old && !said && elsewhere ? <OpenedElsewhere store={elsewhere} /> : null}
      {old && !said && !elsewhere ? (
        <div role="status" style={{ padding: '16px 20px 0' }}>
          <Banner
            tone="warning"
            title={t('session.kept.title')}
            action={{
              content: t(pending ? 'platform.retrying' : 'platform.retry'),
              onAction: () => startTransition(() => router.refresh()),
            }}
          >
            {t('session.kept.body')}
          </Banner>
        </div>
      ) : null}
      {screen ?? (refused || lost ? instead : (kept ?? instead))}
    </Said>
  );
}
