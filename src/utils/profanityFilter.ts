const BLOCKED_TAGS = new Set([
  'ASS',
  'CUM',
  'DIK',
  'DIX',
  'FAG',
  'FCK',
  'FUC',
  'FUK',
  'FUQ',
  'FUX',
  'GAY',
  'JEW',
  'KKK',
  'KOK',
  'KUM',
  'NIG',
  'NGR',
  'PIS',
  'POO',
  'PUS',
  'SEX',
  'SHT',
  'SUK',
  'TIT',
  'TWAT',
  'VAG',
  'WOP',
  'XXX',
]);

function normalizeLeetspeak(tag: string): string {
  return tag
    .replace(/4/g, 'A')
    .replace(/3/g, 'E')
    .replace(/1/g, 'I')
    .replace(/0/g, 'O')
    .replace(/5/g, 'S')
    .replace(/7/g, 'T');
}

export function isAllowedInitials(value: string): boolean {
  const upper = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(upper)) {
    return false;
  }
  if (BLOCKED_TAGS.has(upper)) {
    return false;
  }
  const normalized = normalizeLeetspeak(upper);
  return !BLOCKED_TAGS.has(normalized);
}
