const romanNumerals: Record<string, string> = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9' };

export function normalizeSearch(value: string): string {
  return value.normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function compactSearch(value: string): string {
  return normalizeSearch(value).replaceAll(' ', '');
}

export function courseSearchKey(value: string): string {
  return normalizeSearch(value)
    .split(' ')
    .map((word) => romanNumerals[word] ?? word)
    .join('')
    .replace(/^termo(?=\d+$)/, 'termodinamik');
}
