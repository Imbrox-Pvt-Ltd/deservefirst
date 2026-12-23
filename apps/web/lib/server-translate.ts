/**
 * Web · lib/server-translate.ts
 * The admin's translator for code that runs before anything is drawn.
 *
 * `useTranslate` needs a component. A server page that sorts, searches or names
 * things by their label needs the words first.
 * Layer: web/lib.
 */

import { EN, FR, createTranslator, type Translator } from '@deservefirst/ui';

export const translatorFor = (locale: string): Translator => createTranslator({ en: EN, fr: FR }, locale);
