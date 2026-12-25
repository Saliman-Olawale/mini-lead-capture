import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ContactDraft, ContactInput, RejectedCapture, newDraft } from './contact';
import { ContactApiPort, RejectedSendError,TransientSendError } from './contact-api';
import { OfflineQueuePort } from './offline-queue';

/** Résultat d'une capture, tel que le formulaire doit l'afficher. */
export type CaptureOutcome =
  | { readonly kind: 'sent' }
  | { readonly kind: 'queued' }
  | { readonly kind: 'rejected'; readonly reason: string; readonly clientCaptureId: string };

/** Délais entre deux tentatives après un échec passager (ADR-005 de CaptureAnywhere). */
export const RETRY_DELAYS_MS: readonly number[] = [10_000, 15_000, 30_000, 60_000];
/** Au-delà, un contact qui fait échouer le hub passe dans les refus au lieu d'être retenté sans fin. */
export const MAX_SERVER_ATTEMPTS = 5;

/**
 * Use case « capturer un contact », offline-first :
 * 1. toute capture est d'abord écrite dans la file locale (aucune perte possible) ;
 * 2. la file est ensuite vidée vers le hub, un contact à la fois, dans l'ordre de saisie ;
 * 3. un refus définitif est conservé sur l'appareil jusqu'à correction ou suppression.
 */
@Injectable({ providedIn: 'root' })
export class CaptureService {

  private readonly queue = inject(OfflineQueuePort);
  private readonly api = inject(ContactApiPort);

  // État interne modifiable, exposé en lecture seule.
  private readonly _pending = signal(0);
  private readonly _syncing = signal(false);
  private readonly _rejected = signal<readonly RejectedCapture[]>([]);

  readonly pending = this._pending.asReadonly();
  readonly syncing = this._syncing.asReadonly();
  readonly rejected = this._rejected.asReadonly();
  readonly hasRejected = computed(() => this._rejected().length > 0);

  private drainPromise: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;

  /** Captures dont un appel à capture() attend le résultat. */
  private readonly awaiting = new Set<string>();
  private readonly settled = new Map<string, CaptureOutcome>();
  /** Nombre d'erreurs serveur par contact (en mémoire : repart de zéro au rechargement de l'app). */
  private readonly serverFailures = new Map<string, number>();

  constructor() {
    const onOnline = (): void => this.retryNow();
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') this.retryNow();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      this.clearRetry();
    });

    // Au démarrage : afficher l'attente et les refus conservés, puis renvoyer ce qui est resté en file.
    void this.refreshPending();
    this.refreshRejected().catch((error: unknown) => console.error('Lecture des refus impossible', error));
    this.kick();
  }

  /**
   * Capture un contact. Ne perd jamais la saisie : elle est en file avant toute tentative d'envoi.
   * @param replacing identifiant d'un refus que cette saisie corrige : il disparaît au même moment.
   */
  async capture(input: ContactInput, replacing?: string): Promise<CaptureOutcome> {
    const draft = newDraft(input);
    const id = draft.clientCaptureId;
    this.awaiting.add(id);
    try {
      await this.queue.enqueue(draft, replacing);
      if (replacing !== undefined) await this.refreshRejected();
      await this.refreshPending();
      await this.drain();
      return this.settled.get(id) ?? { kind: 'queued' };
    } finally {
      this.awaiting.delete(id);
      this.settled.delete(id);
    }
  }

  /** Vide la file vers le hub. Un seul vidage à la fois : les appels concurrents partagent le même. */
  drain(): Promise<void> {
    return (this.drainPromise ??= this.runDrain().finally(() => {
      this.drainPromise = null;
    }));
  }

  /** L'utilisateur supprime un refus : définitif, et seulement à sa demande. */
  async dismissRejected(clientCaptureId: string): Promise<void> {
    await this.queue.removeRejected(clientCaptureId);
    await this.refreshRejected();
  }

  private async runDrain(): Promise<void> {
    this._syncing.set(true);
    try {
      for (;;) {
        const batch = await this.queue.getAll();
        if (batch.length === 0) {
          this.retryAttempt = 0;
          return;
        }
        let someFailed = false;
        for (const draft of batch) {
          const result = await this.sendOne(draft);
          if (result === 'unreachable') {
            this.scheduleRetry();   // hub injoignable : les suivants échoueraient aussi, inutile d'insister
            return;
          }
          if (result === 'failed') someFailed = true;   // CE contact échoue, les suivants passent quand même
        }
        if (someFailed) {
          this.scheduleRetry();     // on retentera les contacts en échec plus tard, sans boucler
          return;
        }
        // Tout est passé : on relit la file, une capture a pu arriver pendant l'envoi.
      }
    } finally {
      this._syncing.set(false);
    }
  }

  /** 'done' = envoyé ou refusé (sorti de la file) ; 'failed' = erreur serveur, on réessaiera ; 'unreachable' = hub injoignable. */
  private async sendOne(draft: ContactDraft): Promise<'done' | 'failed' | 'unreachable'> {
    const id = draft.clientCaptureId;
    try {
      await this.api.send(draft);
      await this.queue.remove(id);
      this.serverFailures.delete(id);
      this.settle(id, { kind: 'sent' });
      return 'done';
    } catch (error: unknown) {
      if (error instanceof RejectedSendError) {
        await this.reject(draft, error.message);
        return 'done';
      }
      if (error instanceof TransientSendError && error.origin === 'server') {
        const failures = (this.serverFailures.get(id) ?? 0) + 1;
        if (failures >= MAX_SERVER_ATTEMPTS) {
          await this.reject(draft, `Échec après ${failures} tentatives : ${error.message}`);
          return 'done';
        }
        this.serverFailures.set(id, failures);
        return 'failed';
      }
      return 'unreachable';
    } finally {
      await this.refreshPending();
    }
  }

  /** Sort le contact de la file et le range parmi les refus (une seule transaction IndexedDB). */
  private async reject(draft: ContactDraft, reason: string): Promise<void> {
    const id = draft.clientCaptureId;
    await this.queue.moveToRejected({ draft, reason, rejectedAt: new Date().toISOString() });
    this.serverFailures.delete(id);
    await this.refreshRejected();
    this.settle(id, { kind: 'rejected', reason, clientCaptureId: id });
  }

  private settle(id: string, outcome: CaptureOutcome): void {
    if (this.awaiting.has(id)) this.settled.set(id, outcome);
  }

  private async refreshPending(): Promise<void> {
    this._pending.set(await this.queue.count());
  }

  /** La base est la source de vérité ; le signal n'en est que le reflet affiché. */
  private async refreshRejected(): Promise<void> {
    this._rejected.set(await this.queue.getRejected());
  }

  private kick(): void {
    this.drain().catch((error: unknown) => console.error('Échec du vidage de la file locale', error));
  }

  private retryNow(): void {
    this.clearRetry();
    this.kick();
  }

  private scheduleRetry(): void {
    if (this.retryTimer !== null) return; // une relance est déjà prévue
    const delay = RETRY_DELAYS_MS[Math.min(this.retryAttempt, RETRY_DELAYS_MS.length - 1)];
    this.retryAttempt++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.kick();
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
}