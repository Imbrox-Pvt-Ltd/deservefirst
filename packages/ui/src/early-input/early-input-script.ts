/**
 * UI · early-input/early-input-script.ts
 * What runs in the page before the app does: it remembers, and holds forms back.
 *
 * The server's page can be typed in before its scripts arrive. React does not
 * hear that typing: the words stay on screen, but the form does not have them,
 * and the next change anywhere wipes them. This listens from the first moment.
 *
 * A form sent in that time would go out as a plain page request: the page
 * reloads, the text is lost, and fields can end up in the address. So nothing is
 * sent until the app is listening.
 *
 * Plain ES5 in a string, like the colour script: no build step touches it.
 * Layer: ui.
 */

/** What a person gave a field before the app was listening. */
export interface EarlyInputs {
  /** Set once the app is listening. */
  ready: boolean;
  /** The field, and its value (or whether it is ticked), in the order given. */
  readonly fields: Map<Element, string | boolean>;
  /** The field a word is still being composed in, as for Chinese or Japanese. */
  composing: Element | null;
}

declare global {
  interface Window {
    __dfEarly?: EarlyInputs;
  }
}

export const EARLY_INPUT_SCRIPT = `(function(){
var s=window.__dfEarly={ready:false,fields:new Map(),composing:null};
function note(e){var t=e.target;if(s.ready||!t||!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))return;
s.fields.delete(t);s.fields.set(t,t.type==='checkbox'||t.type==='radio'?t.checked:t.value);}
document.addEventListener('input',note,true);
document.addEventListener('change',note,true);
document.addEventListener('compositionstart',function(e){s.composing=e.target;},true);
document.addEventListener('compositionend',function(){s.composing=null;},true);
document.addEventListener('submit',function(e){if(!s.ready){e.preventDefault();e.stopImmediatePropagation();}},true);
})();`;
