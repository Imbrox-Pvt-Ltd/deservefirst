/**
 * Storefront · tests/support/commented-theme.mjs
 * A small theme written for our tests, with comments and last commas in every
 * kind of JSON a theme has, as one downloaded from elsewhere has them.
 * Layer: tests.
 */

/** The kind of comment an editor puts at the top of every file it writes. */
export const TOP = '/*\n * ------------\n * This file was written by a theme editor.\n * "It" may be { overwritten }, // at any time */\n';
const json = (value) => TOP + JSON.stringify(value, null, 2);

export const COMMENTED = {
  'layout/theme.liquid': "<html><body>{% sections 'top' %}{{ content_for_layout }}<i>{{ settings.motto }}</i><b>{{ 'general.hello' | t }}</b></body></html>",
  'config/settings_schema.json': `[
  // What the theme is called
  { "name": "theme_info", "theme_name": "Commented", },
  /* Words */ { "name": "Words", "settings": [{ "type": "text", "id": "motto", "label": "Motto" },] },
]`,
  'config/settings_data.json': json({ current: { motto: 'https://example.test/* not a comment */ // nor this' } }),
  'locales/en.default.json': json({ general: { hello: 'Hello // you' } }),
  'locales/en.default.schema.json': json({ names: { words: 'Some words' } }),
  'sections/top.json': json({ name: 'Top', type: 'header', sections: { bar: { type: 'words', settings: { heading: 'Top bar' } } }, order: ['bar'] }),
  'sections/words.liquid': `<h2>{{ section.settings.heading }}</h2>
{% schema %}
{
  "name": "t:names.words", // shown in the editor
  /* one setting */
  "settings": [{ "type": "text", "id": "heading", "label": "Heading", "default": "Default" },],
}
{% endschema %}`,
  'templates/index.json': json({ sections: { a: { type: 'words', settings: { heading: 'Home /* page */' } }, b: { type: 'words', settings: {} } }, order: ['a', 'b'] }),
};
