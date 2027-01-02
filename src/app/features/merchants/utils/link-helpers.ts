import { HttpErrorResponse } from '@angular/common/http';
import {
  DescriptionLinkResult,
  DescriptionLinkUndoResult,
  LookAlikeWarning,
} from '@models/merchant.model';
import { catchError, concat, map, Observable, of, toArray } from 'rxjs';
import { ToastAction, ToastService } from '@core/services/toast.service';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { BULK_LINK_LIMIT, chunk, formatCount } from './merchant-helpers';

export interface LinkOutcome {
  items: string[];
  ok: boolean;
  message: string;
  result: DescriptionLinkResult | null;
  status: number;
}

export interface LastLink {
  merchantName: string;
  linked: number;
  filled: number;
  results: DescriptionLinkResult[];
}

export interface UndoOutcome {
  restored: number;
  skipped: number;
  linksRestored: number;
  failed: boolean;
  remaining: DescriptionLinkResult[];
  reason?: string;
}

interface LinkReport {
  ok: boolean;
  text: string;
}

export function linkInBatches(
  api: MerchantApiService,
  merchantId: number,
  descriptions: string[],
): Observable<LinkOutcome[]> {
  const send = (items: string[]): Observable<LinkOutcome> =>
    api.addDescriptionLinks(merchantId, items).pipe(
      map((result: DescriptionLinkResult): LinkOutcome => ({
        items,
        ok: true,
        message: '',
        result,
        status: 0,
      })),
      catchError((error: HttpErrorResponse) =>
        of({
          items,
          ok: false,
          message: error.error?.detail || 'Failed to link descriptions',
          result: null,
          status: error.status,
        }),
      ),
    );
  return concat(...chunk(descriptions, BULK_LINK_LIMIT).map(send)).pipe(toArray());
}

export function lastLinkOf(merchantName: string, outcomes: LinkOutcome[]): LastLink | null {
  const results: DescriptionLinkResult[] = outcomes
    .map((o: LinkOutcome): DescriptionLinkResult | null => o.result)
    .filter((r: DescriptionLinkResult | null): r is DescriptionLinkResult => r !== null);
  if (results.length === 0) return null;
  return {
    merchantName,
    linked: results.reduce((n: number, r: DescriptionLinkResult) => n + (r.linkedCount ?? 0), 0),
    filled: results.reduce(
      (n: number, r: DescriptionLinkResult) => n + (r.transactionsFilled ?? 0),
      0,
    ),
    results,
  };
}

export function undoLink(
  api: MerchantApiService,
  link: LastLink,
  previous: UndoOutcome | null = null,
): Observable<UndoOutcome> {
  const pending: DescriptionLinkResult[] = previous?.remaining ?? link.results;
  let reason: string | undefined;
  const send = (result: DescriptionLinkResult): Observable<DescriptionLinkUndoResult | null> =>
    api.undoDescriptionLinks(result).pipe(
      catchError((error: HttpErrorResponse) => {
        reason ??= error.error?.detail;
        return of(null);
      }),
    );
  return concat(...pending.map(send)).pipe(
    toArray(),
    map((answers: (DescriptionLinkUndoResult | null)[]): UndoOutcome => {
      const remaining: DescriptionLinkResult[] = pending.filter(
        (_: DescriptionLinkResult, i: number): boolean => answers[i] === null,
      );
      return {
        restored:
          (previous?.restored ?? 0) +
          answers.reduce(
            (n: number, a) => n + (a?.linksRestored ?? 0) + (a?.transactionsRestored ?? 0),
            0,
          ),
        skipped:
          (previous?.skipped ?? 0) +
          answers.reduce(
            (n: number, a) => n + (a?.linksSkipped ?? 0) + (a?.skippedTransactionIds?.length ?? 0),
            0,
          ),
        linksRestored:
          (previous?.linksRestored ?? 0) +
          answers.reduce((n: number, a) => n + (a?.linksRestored ?? 0), 0),
        failed: remaining.length > 0,
        remaining,
        reason,
      };
    }),
  );
}

export function lastLinkText(link: LastLink): string {
  const filled: string =
    link.filled === 0
      ? 'no transactions filled'
      : `${formatCount(link.filled)} ${link.filled === 1 ? 'transaction' : 'transactions'} filled`;
  return `Linked ${formatCount(link.linked)} to ${link.merchantName} · ${filled}`;
}

export function undoneText(outcome: UndoOutcome): string {
  if (outcome.failed) return "Couldn't undo the whole link. Some of it may still be in place.";
  if (outcome.skipped === 0) return 'Link undone';
  return `Link undone · ${formatCount(outcome.skipped)} changed since and ${outcome.skipped === 1 ? 'was' : 'were'} kept`;
}

export function linkFailureText(outcomes: LinkOutcome[]): string | null {
  const count = (ok: boolean): number =>
    outcomes
      .filter((o: LinkOutcome): boolean => o.ok === ok)
      .reduce((n: number, o: LinkOutcome) => n + o.items.length, 0);
  const failed: LinkOutcome | undefined = outcomes.find((o: LinkOutcome): boolean => !o.ok);
  return failed ? `Linked ${count(true)}, ${count(false)} failed: ${failed.message}` : null;
}

function linkReport(merchantName: string, outcomes: LinkOutcome[]): LinkReport {
  const failure: string | null = linkFailureText(outcomes);
  if (failure !== null) return { ok: false, text: failure };
  const link: LastLink | null = lastLinkOf(merchantName, outcomes);
  return { ok: true, text: link ? lastLinkText(link) : '' };
}

function undoReport(outcome: UndoOutcome): LinkReport {
  const reason: string = outcome.failed && outcome.reason ? ` ${outcome.reason}` : '';
  return { ok: !outcome.failed, text: `${undoneText(outcome)}${reason}` };
}

export function reportLinkAfterLeaving(
  toast: ToastService,
  api: MerchantApiService,
  merchantName: string,
  outcomes: LinkOutcome[],
): void {
  const link: LastLink | null = lastLinkOf(merchantName, outcomes);
  showReport(
    toast,
    linkReport(merchantName, outcomes),
    link && undoAction(toast, api, link, 'Undo', null),
  );
}

export function reportUndoAfterLeaving(
  toast: ToastService,
  api: MerchantApiService,
  link: LastLink,
  outcome: UndoOutcome,
): void {
  showReport(
    toast,
    undoReport(outcome),
    outcome.failed ? undoAction(toast, api, link, 'Retry undo', outcome) : null,
  );
}

export function warnedDescriptions(warnings: readonly LookAlikeWarning[]): Set<string> {
  return new Set<string>(warnings.flatMap((w: LookAlikeWarning): string[] => w.descriptions));
}

export function warningText(warning: LookAlikeWarning, total: number, targetName: string): string {
  const count: number = warning.descriptions.length;
  const one: boolean = count === 1;
  const subject: string =
    count === total ? (one ? 'This one' : `All ${count} of these`) : `${count} of these`;
  const parts: string[] = [];
  if (warning.words.length > 0) {
    parts.push(
      `${one ? 'contains' : 'contain'} ${joinWords(warning.words)}, which ${targetName} doesn't`,
    );
  }
  if (warning.missingWords.length > 0) {
    parts.push(
      `${one ? 'lacks' : 'lack'} ${joinWords(warning.missingWords)}, which ${targetName} has`,
    );
  }
  const claim = `${subject} ${parts.join(', and ')}.`;
  if (warning.merchants.length > 0) {
    const names: string[] = warning.merchants.map((m) => m.name);
    return `${claim} ${joinWords(names)} ${names.length === 1 ? 'exists' : 'exist'}.`;
  }
  if (warning.nextToGroup) {
    return `${claim} ${warning.groupName} is its own group, apart from ${warning.nextToGroup}.`;
  }
  return claim;
}

function undoAction(
  toast: ToastService,
  api: MerchantApiService,
  link: LastLink,
  label: string,
  previous: UndoOutcome | null,
): ToastAction {
  let used = false;
  return {
    label,
    run: (): void => {
      if (used) return;
      used = true;
      undoLink(api, link, previous).subscribe((outcome: UndoOutcome): void =>
        reportUndoAfterLeaving(toast, api, link, outcome),
      );
    },
  };
}

function showReport(toast: ToastService, report: LinkReport, action: ToastAction | null): void {
  const show = (...message: Parameters<ToastService['error']>): void =>
    report.ok ? toast.success(...message) : toast.error(...message);
  if (action) show(report.text, undefined, action);
  else show(report.text);
}

function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}
