import { DestroyRef, inject, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, Observable, of } from 'rxjs';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { RuleOfferMemory } from '@features/rules/components/rule-offer/rule-offer.component';
import { DescriptionLinkCheck, LookAlikeWarning, Merchant } from '@models/merchant.model';
import {
  LastLink,
  lastLinkOf,
  linkFailureText,
  linkInBatches,
  LinkOutcome,
  reportLinkAfterLeaving,
  reportUndoAfterLeaving,
  UndoOutcome,
  undoLink,
} from './utils/link-helpers';

export interface LinkRequest {
  key: string;
  merchant: Merchant;
  descriptions: string[];
}

export interface PendingGuard extends LinkRequest {
  warnings: LookAlikeWarning[];
  checkFailed: boolean;
}

export interface RuleOffer {
  key: string;
  merchant: Merchant;
  descriptions: string[];
  anchorKey: string | null;
  nextKey: string | null;
  memory?: RuleOfferMemory;
}

export interface MerchantLastLink {
  merchantId: number;
  link: LastLink;
}

export interface LinkFinish {
  request: LinkRequest;
  linked: string[];
  failed: string[];
  failure: string | null;
  merchantGone: boolean;
  focusAtStart: Element | null;
}

export interface MerchantLinkOptions {
  finished: (finish: LinkFinish) => void;
  undoFinished: (last: MerchantLastLink, linksRestored: number) => void;
  stillWanted?: (request: LinkRequest) => boolean;
}

export class MerchantLinkStore {
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly linking: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());
  readonly guard: WritableSignal<PendingGuard | null> = signal<PendingGuard | null>(null);
  readonly lastLink: WritableSignal<MerchantLastLink | null> = signal<MerchantLastLink | null>(
    null,
  );
  readonly undoing: WritableSignal<boolean> = signal(false);
  readonly undone: WritableSignal<UndoOutcome | null> = signal<UndoOutcome | null>(null);
  readonly offer: WritableSignal<RuleOffer | null> = signal<RuleOffer | null>(null);

  constructor(private readonly options: MerchantLinkOptions) {}

  canLink(key: string): boolean {
    return !this.linking().has(key) && !this.undoing();
  }

  link(request: LinkRequest): void {
    if (!this.canLink(request.key) || request.descriptions.length === 0) return;
    this.guard.set(null);
    this.offer.set(null);
    this.setLinking(request.key, true);
    this.merchantApi
      .checkDescriptionLinks(request.merchant.id, request.descriptions)
      .pipe(
        catchError((): Observable<DescriptionLinkCheck | null> => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((check: DescriptionLinkCheck | null): void => {
        if (this.options.stillWanted && !this.options.stillWanted(request)) {
          this.setLinking(request.key, false);
          return;
        }
        if (!check || check.warnings.length > 0) {
          this.setLinking(request.key, false);
          this.guard.set({ ...request, warnings: check?.warnings ?? [], checkFailed: !check });
          return;
        }
        this.send(request);
      });
  }

  linkChecked(request: LinkRequest): void {
    if (!this.canLink(request.key) || request.descriptions.length === 0) return;
    this.guard.set(null);
    this.setLinking(request.key, true);
    this.send(request);
  }

  undo(): void {
    const last: MerchantLastLink | null = this.lastLink();
    const previous: UndoOutcome | null = this.undone();
    if (!last || this.undoing() || (previous && !previous.failed)) return;
    this.offer.set(null);
    this.undoing.set(true);
    undoLink(this.merchantApi, last.link, previous)
      .pipe(finalize((): void => this.undoing.set(false)))
      .subscribe((outcome: UndoOutcome): void => {
        if (this.destroyRef.destroyed) {
          reportUndoAfterLeaving(this.toast, this.merchantApi, last.link, outcome);
          return;
        }
        if (this.lastLink() === last) this.undone.set(outcome);
        this.options.undoFinished(last, outcome.linksRestored - (previous?.linksRestored ?? 0));
      });
  }

  dismissLastLink(): void {
    this.lastLink.set(null);
    this.undone.set(null);
  }

  private send(request: LinkRequest): void {
    const { key, merchant, descriptions } = request;
    const focusAtStart: Element | null = document.activeElement;
    linkInBatches(this.merchantApi, merchant.id, descriptions)
      .pipe(finalize((): void => this.setLinking(key, false)))
      .subscribe((outcomes: LinkOutcome[]): void => {
        if (this.destroyRef.destroyed) {
          reportLinkAfterLeaving(this.toast, this.merchantApi, merchant.name, outcomes);
          return;
        }
        const link: LastLink | null = lastLinkOf(merchant.name, outcomes);
        if (link) {
          this.lastLink.set({ merchantId: merchant.id, link });
          this.undone.set(null);
        }
        const items = (ok: boolean): string[] =>
          outcomes
            .filter((o: LinkOutcome): boolean => o.ok === ok)
            .flatMap((o: LinkOutcome): string[] => o.items);
        this.options.finished({
          request,
          linked: items(true),
          failed: items(false),
          failure: linkFailureText(outcomes),
          merchantGone: outcomes.some((o: LinkOutcome): boolean => o.status === 404),
          focusAtStart,
        });
      });
  }

  private setLinking(key: string, on: boolean): void {
    const next = new Set<string>(this.linking());
    if (on) next.add(key);
    else next.delete(key);
    this.linking.set(next);
  }
}

export function focusHasNotMoved(focusAtStart: Element | null): boolean {
  const now: Element | null = document.activeElement;
  return now === focusAtStart || now === null || now === document.body;
}
