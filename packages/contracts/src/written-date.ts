/**
 * Contracts · written-date.ts
 * How a date is written, in the languages this install has.
 *
 * Spelled out here because every engine writes one in its own way. For the same
 * moment the server says "Dec 7, 2026, 4:05 PM" and Safari "Dec 7, 2026 at
 * 4:05 PM"; in French, Firefox says "04:05" where the server says "4:05". An
 * admin page is drawn on the server and again in the browser, and one different
 * character makes React rebuild it.
 * Layer: contracts (pure functions).
 */

const ENGLISH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTHS: Readonly<Record<string, readonly string[]>> = {
  en: ENGLISH,
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
  hi: ['जन॰', 'फ़र॰', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल॰', 'अग॰', 'सित॰', 'अक्तू॰', 'नव॰', 'दिस॰'],
};

/** English that puts the month first; the rest of it puts the day first. */
const MONTH_FIRST = new Set(['en', 'en-US', 'en-CA']);

/** Writes a wall clock, given as if it were UTC. A language not listed reads English. */
export function writtenDate(wall: Date, locale: string, withTime: boolean): string {
  const language = locale.split('-')[0]!;
  const known = language in MONTHS;
  const month = (MONTHS[language] ?? ENGLISH)[wall.getUTCMonth()]!;
  const [day, year] = [wall.getUTCDate(), wall.getUTCFullYear()];
  const date =
    !known || MONTH_FIRST.has(locale)
      ? `${month} ${day}, ${year}`
      : `${day}${language === 'de' ? '.' : ''} ${month} ${year}`;
  if (!withTime) return date;

  const hour = wall.getUTCHours();
  const minute = String(wall.getUTCMinutes()).padStart(2, '0');
  const halves = !known || language === 'hi' || (language === 'en' && locale !== 'en-GB');
  if (halves) return `${date}, ${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
  return locale === 'fr-CA' ? `${date}, ${hour} h ${minute}` : `${date}, ${hour}:${minute}`;
}
