/**
 * The hidden diagnostic mode (2026-12-30): `?diag=1` turns it on, `?diag=0`
 * or the panel's Turn off turns it off. Off by default. Once on, it stays on
 * in this browser for this site — from page to page, in a new tab, after the
 * phone closes Safari (2026-12-31: kept for the tab only, a link opened in a
 * new tab lost it). It measures in the page and shows what it measured, with
 * a button to copy a short report; it sends nothing anywhere, and keeps
 * nothing but the switch itself.
 *
 * Plain `.ts`: the root layout puts `diagInitScript` in the page's <head>,
 * so the switch is read before anything runs, and with it on, the errors of
 * the page's first moments are kept for the report.
 */

export const DIAG_KEY = "mishmishah:diag";

/** Whether the mode is on: `?diag=1` or `?diag=0` in the address decide; otherwise as it was last left here. */
export function diagOn(search: string, stored: string | null): boolean {
  const m = /[?&]diag=([01])(?:&|#|$)/.exec(search);
  return m ? m[1] === "1" : stored === "1";
}

/*
  Reads the switch into the site's storage; with the mode on, keeps the
  page's errors from its first moments, before the panel's own code arrives.
  Nothing else: with the mode off, nothing is kept and nothing listens.
*/
export const diagInitScript = `(function(){try{var k='${DIAG_KEY}';var m=/[?&]diag=([01])(?:&|#|$)/.exec(location.search);if(m){if(m[1]==='1')localStorage.setItem(k,'1');else localStorage.removeItem(k);}if(localStorage.getItem(k)!=='1')return;var d=window.__diagEarly={errors:[]};addEventListener('error',function(e){var t=e.target;var el=t&&t!==window;d.errors.push({at:performance.now(),kind:el?'load':'script',msg:String(el?(t.currentSrc||t.src||t.href||t.tagName):(e.message||'')).slice(0,200)});},true);addEventListener('unhandledrejection',function(e){var r=e.reason;d.errors.push({at:performance.now(),kind:'promise',msg:String(r&&(r.message||r)).slice(0,200)});});}catch(e){}})();`;
