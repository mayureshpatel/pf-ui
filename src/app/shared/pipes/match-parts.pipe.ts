import { Pipe, PipeTransform } from '@angular/core';

export interface MatchPart {
  readonly text: string;
  readonly match: boolean;
}

export function matchParts(text: string, term: string): MatchPart[] {
  const needle: string = term.trim().toLowerCase();
  if (!text || !needle) return [{ text, match: false }];
  const haystack: string = text.toLowerCase();
  const parts: MatchPart[] = [];
  let from = 0;
  let at: number = haystack.indexOf(needle);
  while (at !== -1) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    parts.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
    at = haystack.indexOf(needle, from);
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts;
}

@Pipe({ name: 'matchParts', standalone: true })
export class MatchPartsPipe implements PipeTransform {
  transform(text: string, term: string): MatchPart[] {
    return matchParts(text, term);
  }
}
