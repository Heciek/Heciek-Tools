// Windows może mieć wyłączone animacje. Program tego słucha, chyba że ktoś włączy je w Ustawieniach (aniw).
// Reguły „bez ruchu” ze stylów tracą wtedy warunek i przestają działać, od razu i bez przeładowania.
export const bezRuchu = matchMedia('(prefers-reduced-motion: reduce)');
let ruszone = [];
export function mimoWindows(tak) {
  if (tak === !!ruszone.length) return;
  if (!tak) { for (const r of ruszone) r.media.mediaText = '(prefers-reduced-motion: reduce)'; ruszone = []; return; }
  for (const a of document.styleSheets) for (const r of a.cssRules) if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) { r.media.mediaText = 'not all'; ruszone.push(r); }
}
