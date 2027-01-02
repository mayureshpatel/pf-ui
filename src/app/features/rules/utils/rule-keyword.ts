const MIN_KEYWORD_LENGTH = 3;

const LOCATION_STATES: ReadonlySet<string> = new Set([
  'AK',
  'AZ',
  'AR',
  'CA',
  'CT',
  'FL',
  'GA',
  'IL',
  'IA',
  'KS',
  'KY',
  'MD',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
]);

const MIN_WORDS_FOR_LOCATION_TAIL = 4;

export function singleKeyword(description: string): string {
  if (!description.includes(',')) return description;
  return description
    .split(',')
    .map((part: string): string => part.trim())
    .reduce((longest: string, part: string): string =>
      part.length > longest.length ? part : longest,
    );
}

function words(text: string): string[] {
  return text.split(/\s+/).filter((word: string): boolean => word.length > 0);
}

function trimToName(description: string): string {
  const kept: string[] = [];
  for (const word of words(singleKeyword(description))) {
    if (!/\d/.test(word)) {
      kept.push(word);
      continue;
    }
    const star: number = word.indexOf('*');
    const head: string = star > 0 ? word.slice(0, star) : '';
    if (head && !/\d/.test(head)) kept.push(head);
    break;
  }
  const last: string | undefined = kept[kept.length - 1];
  const hasLocationTail: boolean =
    kept.length >= MIN_WORDS_FOR_LOCATION_TAIL && last !== undefined && LOCATION_STATES.has(last);
  return (hasLocationTail ? kept.slice(0, -2) : kept).join(' ');
}

export function trimmedKeyword(description: string): string {
  const whole: string = singleKeyword(description).trim();
  const trimmed: string = trimToName(description);
  return trimmed.length >= MIN_KEYWORD_LENGTH ? trimmed : whole;
}

export function sharedKeyword(descriptions: string[]): string {
  if (descriptions.length === 0) return '';
  if (descriptions.length === 1) return trimmedKeyword(descriptions[0]);

  const first: string[] = words(descriptions[0]);
  const others: string[][] = descriptions
    .slice(1)
    .map((description: string): string[] => words(description).map((w: string) => w.toLowerCase()));
  const containsRun = (run: string[], list: string[]): boolean => {
    const wanted: string = run.map((w: string): string => w.toLowerCase()).join(' ');
    for (let from = 0; from + run.length <= list.length; from++) {
      if (list.slice(from, from + run.length).join(' ') === wanted) return true;
    }
    return false;
  };

  let best = '';
  for (let length = first.length; length >= 1; length--) {
    for (let from = 0; from + length <= first.length; from++) {
      const run: string[] = first.slice(from, from + length);
      const text: string = run.join(' ');
      if (text.length > best.length && others.every((list) => containsRun(run, list))) {
        best = text;
      }
    }
  }

  const keyword: string = trimToName(best);
  return keyword.length >= MIN_KEYWORD_LENGTH ? keyword : '';
}
