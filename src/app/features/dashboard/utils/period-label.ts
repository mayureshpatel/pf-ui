export interface DateRange {
  start: string;
  end: string;
}

const DAY_MS = 86_400_000;

const parse = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const toIso = (date: Date): string => date.toISOString().split('T')[0];

const MONTH_YEAR = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const SHORT_DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const SHORT_DATE_WITH_YEAR = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function previousRange(range: DateRange): DateRange {
  const start: Date = parse(range.start);
  const end: Date = parse(range.end);

  const startsJanuaryFirst: boolean = start.getUTCMonth() === 0 && start.getUTCDate() === 1;
  const sameYear: boolean = start.getUTCFullYear() === end.getUTCFullYear();
  const wholeJanuary: boolean = end.getUTCMonth() === 0 && end.getUTCDate() === 31;
  if (startsJanuaryFirst && sameYear && !wholeJanuary) {
    const year: number = start.getUTCFullYear() - 1;
    const lastDay: number = new Date(Date.UTC(year, end.getUTCMonth() + 1, 0)).getUTCDate();
    return {
      start: toIso(new Date(Date.UTC(year, 0, 1))),
      end: toIso(new Date(Date.UTC(year, end.getUTCMonth(), Math.min(end.getUTCDate(), lastDay)))),
    };
  }

  if (startsMonthAndStaysInIt(start, end)) {
    const first: Date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
    const lastDay: number = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const endDay: number = isWholeMonth(range) ? lastDay : Math.min(end.getUTCDate(), lastDay);
    return {
      start: toIso(first),
      end: toIso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), endDay))),
    };
  }

  const days: number = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
  return {
    start: toIso(new Date(start.getTime() - days * DAY_MS)),
    end: toIso(new Date(start.getTime() - DAY_MS)),
  };
}

function startsMonthAndStaysInIt(start: Date, end: Date): boolean {
  return (
    start.getUTCDate() === 1 &&
    end.getTime() > start.getTime() &&
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth()
  );
}

export function monthRange(month: number, year: number): DateRange {
  return {
    start: toIso(new Date(Date.UTC(year, month - 1, 1))),
    end: toIso(new Date(Date.UTC(year, month, 0))),
  };
}

export function previousMonthRange(month: number, year: number): DateRange {
  return month === 1 ? monthRange(12, year - 1) : monthRange(month - 1, year);
}

export function formatRange(range: DateRange): string {
  const start: Date = parse(range.start);
  const end: Date = parse(range.end);

  if (range.start === range.end) {
    return SHORT_DATE_WITH_YEAR.format(start);
  }

  if (isWholeMonth(range)) {
    return MONTH_YEAR.format(start);
  }

  const startLabel: string =
    start.getUTCFullYear() === end.getUTCFullYear()
      ? SHORT_DATE.format(start)
      : SHORT_DATE_WITH_YEAR.format(start);
  return `${startLabel} to ${SHORT_DATE_WITH_YEAR.format(end)}`;
}

function isWholeMonth(range: DateRange): boolean {
  const start: Date = parse(range.start);
  const end: Date = parse(range.end);
  const sameMonth: boolean =
    start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  const lastDay: number = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return sameMonth && start.getUTCDate() === 1 && end.getUTCDate() === lastDay;
}

export function describePeriod(current: DateRange, previous: DateRange): string {
  if (
    isWholeMonth(previous) ||
    isSameDatesPriorYear(current, previous) ||
    isPriorMonthSpan(current, previous)
  ) {
    return `${formatRange(current)} compared with ${formatRange(previous)}`;
  }

  const days: number =
    Math.round((parse(previous.end).getTime() - parse(previous.start).getTime()) / DAY_MS) + 1;
  const length: string = days === 1 ? 'the day before' : `the ${days} days before`;
  return `${formatRange(current)} compared with ${length} (${formatRange(previous)})`;
}

function isSameDatesPriorYear(current: DateRange, previous: DateRange): boolean {
  return (
    current.start.slice(5) === previous.start.slice(5) &&
    Number(current.start.slice(0, 4)) - 1 === Number(previous.start.slice(0, 4)) &&
    Number(current.end.slice(0, 4)) - 1 === Number(previous.end.slice(0, 4))
  );
}

function isPriorMonthSpan(current: DateRange, previous: DateRange): boolean {
  const start: Date = parse(current.start);
  const prior: Date = parse(previous.start);
  return (
    startsMonthAndStaysInIt(start, parse(current.end)) &&
    prior.getUTCDate() === 1 &&
    prior.getUTCFullYear() * 12 + prior.getUTCMonth() ===
      start.getUTCFullYear() * 12 + start.getUTCMonth() - 1
  );
}
