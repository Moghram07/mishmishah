/**
 * The hidden diagnostic mode (2026-12-30): `?diag=1` turns it on for the
 * tab it is opened in, `?diag=0` turns it off; it stays on through the
 * site's pages until then, or until the tab is closed. Off by default. It
 * measures in the page and shows what it measured, with a button to copy a
 * short report; it sends nothing anywhere.
 *
 * Plain `.ts`: the root layout puts `diagInitScript` in the page's <head>,
 * so the switch is read before anything runs, and with it on, the errors of
 * the page's first moments are kept for the report.
 */

export const DIAG_KEY = "mishmishah:diag";

/** Whether the mode is on: `?diag=1` or `?diag=0` in the address decide; otherwise as it was in this tab. */
export function diagOn(search: string, stored: string | null): boolean {
  const m = /[?&]diag=([01])(?:&|#|$)/.exec(search);
  return m ? m[1] === "1" : stored === "1";
}

/*
  Reads the switch into the tab's storage; with the mode on, keeps the
  page's errors from its first moments, before the panel's own code arrives.
  Nothing else: with the mode off, nothing is kept and nothing listens.
*/
export const diagInitScript = `(function(){try{var k='${DIAG_KEY}';var m=/[?&]diag=([01])(?:&|#|$)/.exec(location.search);if(m){if(m[1]==='1')sessionStorage.setItem(k,'1');else sessionStorage.removeItem(k);}if(sessionStorage.getItem(k)!=='1')return;var d=window.__diagEarly={errors:[]};addEventListener('error',function(e){var t=e.target;var el=t&&t!==window;d.errors.push({at:performance.now(),kind:el?'load':'script',msg:String(el?(t.currentSrc||t.src||t.href||t.tagName):(e.message||'')).slice(0,200)});},true);addEventListener('unhandledrejection',function(e){var r=e.reason;d.errors.push({at:performance.now(),kind:'promise',msg:String(r&&(r.message||r)).slice(0,200)});});}catch(e){}})();`;
