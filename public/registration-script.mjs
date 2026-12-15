// Permit Latin letters with accents, ASCII keyboard symbols and common typographic punctuation.
export function usesLatinScript(value) {
  const other = value.normalize('NFC').replace(/\p{Script=Latin}[\u0300-\u036f]*/gu, '');
  return /^[\x20-\x7e\p{Zs}\p{Sc}\u2010-\u201f]*$/u.test(other);
}
