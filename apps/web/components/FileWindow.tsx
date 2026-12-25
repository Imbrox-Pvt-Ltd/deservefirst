/**
 * Web · components/FileWindow.tsx
 * The window one file has to itself: a bar with the way out, the file on a dark
 * ground, and what is known about it in panels beside it.
 *
 * Dark whatever scheme the admin is in, so that a picture is judged against the
 * same ground by everybody. The colours are the kit's own dark ones, set on
 * this part of the page only.
 * Layer: web.
 */

import { Button, color, cssVarsFor, RADIUS, useTranslate, useWindowTitle } from '@deservefirst/ui';
import { useContext, type CSSProperties, type ReactNode } from 'react';

import { EditorPlace } from './theme-editor/EditorFrame';

const CSS = `
.df-file { display: flex; flex-direction: column; height: 100dvh; }
.df-file__bar { display: flex; align-items: center; gap: 12px; padding: 12px 16px; min-height: 56px; box-sizing: border-box; }
.df-file__name { flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.df-file__actions { display: flex; gap: 8px; }
.df-file__body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 342px; }
.df-file__ground { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; min-width: 0; }
.df-file__side { overflow-y: auto; padding: 24px 24px 24px 8px; display: flex; flex-direction: column; gap: 8px; }
.df-file__panel { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.df-file__panel h2 { margin: 0; font-size: 15px; font-weight: 600; }
@media (max-width: 860px) {
  .df-file { height: auto; min-height: 100dvh; }
  .df-file__bar { position: sticky; top: 0; z-index: 2; }
  .df-file__body { display: block; }
  .df-file__side { padding: 0 16px 24px; }
  .df-file__ground { padding: 16px; }
}
`;

export function FileWindow({ title, onExit, actions, picture, under, children }: {
  readonly title: string;
  onExit(): void;
  readonly actions?: ReactNode;
  readonly picture: ReactNode;
  /** Said below the picture. */
  readonly under?: ReactNode;
  readonly children: ReactNode;
}) {
  const t = useTranslate();
  useWindowTitle(title, useContext(EditorPlace));
  const dark = {
    ...cssVarsFor('dark'), colorScheme: 'dark', background: '#0b0c0e', color: color('text'),
  } as CSSProperties;
  return (
    <div className="df-file" style={dark}>
      <style>{CSS}</style>
      <header className="df-file__bar" style={{ background: color('surface') }}>
        <Button size="slim" variant="tertiary" icon="arrow-left" accessibilityLabel={t('files.exit')} onClick={onExit} />
        <h1 className="df-file__name" title={title}>{title}</h1>
        <div className="df-file__actions">{actions}</div>
      </header>
      <div className="df-file__body">
        <div className="df-file__ground">
          {picture}
          {under}
        </div>
        <div className="df-file__side">{children}</div>
      </div>
    </div>
  );
}

export function Panel({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="df-file__panel" style={{ background: color('surface'), borderRadius: RADIUS['300'] }}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
