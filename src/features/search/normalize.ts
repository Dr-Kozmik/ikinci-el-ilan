const romanNumerals: Record<string, string> = {
  ii: '2',
  iii: '3',
  iv: '4',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
};

const trailingRomanNumerals: Record<string, string> = {
  ...romanNumerals,
  i: '1',
  v: '5',
  x: '10',
};

const arabicToRoman: Record<string, string> = {
  '1': 'i',
  '2': 'ii',
  '3': 'iii',
  '4': 'iv',
  '5': 'v',
  '6': 'vi',
  '7': 'vii',
  '8': 'viii',
  '9': 'ix',
  '10': 'x',
};

const courseAbbreviations: Record<string, string> = {
  termo: 'termodinamik',
  mat: 'matematik',
  fiz: 'fizik',
  kim: 'kimya',
  dif: 'diferansiyel',
  diff: 'diferansiyel',
  muk: 'mukavemet',
  ist: 'istatistik',
  algo: 'algoritma',
};

const MAX_SEARCH_VARIANTS = 16;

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

function splitCourseTokens(value: string): string[] {
  const normalized = normalizeSearch(value);
  if (!normalized) return [];
  const tokens: string[] = [];
  for (const word of normalized.split(' ')) {
    const split = /^([a-z]+)(\d+)$/.exec(word);
    if (split && courseAbbreviations[split[1]]) {
      tokens.push(split[1], split[2]);
    } else {
      tokens.push(word);
    }
  }
  return tokens;
}

export function courseSearchKey(value: string): string {
  const tokens = splitCourseTokens(value);
  if (tokens.length === 0) return '';
  return tokens
    .map((word, index) => (index > 0 ? trailingRomanNumerals[word] : romanNumerals[word]) ?? word)
    .join('')
    .replace(/^termo(?=\d+$)/, 'termodinamik');
}

export function expandSearchQuery(value: string): string[] {
  const compact = compactSearch(value);
  if (!compact) return [];

  const tokens = splitCourseTokens(value);
  const perTokenOptions = tokens.map((token, index) => {
    const options = [token];
    const expanded = courseAbbreviations[token];
    if (expanded) options.push(expanded);

    const romanMap = index > 0 ? trailingRomanNumerals : romanNumerals;
    const asArabic = romanMap[token];
    if (asArabic) options.push(asArabic);

    const asRoman = index > 0 ? arabicToRoman[token] : undefined;
    if (asRoman) options.push(asRoman);

    return [...new Set(options)];
  });

  const variants = new Set<string>([compact]);
  const key = courseSearchKey(value);
  if (key) variants.add(key);

  let prefixes = [''];
  for (const options of perTokenOptions) {
    const next: string[] = [];
    for (const prefix of prefixes) {
      for (const option of options) {
        next.push(prefix + option);
        if (next.length >= MAX_SEARCH_VARIANTS) break;
      }
      if (next.length >= MAX_SEARCH_VARIANTS) break;
    }
    prefixes = next;
  }

  for (const candidate of prefixes) {
    if (candidate) variants.add(candidate);
    if (variants.size >= MAX_SEARCH_VARIANTS) break;
  }

  return [...variants];
}

export function matchesSearchText(text: string, query: string): boolean {
  const haystack = compactSearch(text);
  if (!haystack) return false;
  return expandSearchQuery(query).some((term) => haystack.includes(term));
}
