import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ContactDraft, ContactInput, RejectedCapture, newDraft } from './contact';
import { ContactApiPort, RejectedSendError } from './contact-api';
import { OfflineQueuePort } from './offline-queue';

/** Résultat d'une capture, tel que le formulaire doit l'afficher. */
export type CaptureOutcome =
  | { readonly kind: 'sent' }
  | { readonly kind: 'queued' }
  | { readonly kind: 'rejected'; readonly reason: string; readonly clientCaptureId: string };

/** Délais entre deux tentatives après un échec passager (ADR-005 de CaptureAnywhere). */
export const RETRY_DELAYS_MS: readonly number[] = [10_000, 15_000, 30_000, 60_000];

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
      // On relit la file à chaque passage : une capture arrivée pendant le vidage est aussi envoyée.
      for (;;) {
        const batch = await this.queue.getAll();
        if (batch.length === 0) {
          this.retryAttempt = 0;
          return;
        }
        for (const draft of batch) {
          const keepGoing = await this.sendOne(draft);
          if (!keepGoing) {
            this.scheduleRetry();
            return;
          }
        }
      }
    } finally {
      this._syncing.set(false);
    }
  }

  /** @returns false si l'échec est passager : il faut s'arrêter et réessayer plus tard. */
  private async sendOne(draft: ContactDraft): Promise<boolean> {
    const id = draft.clientCaptureId;
    try {
      await this.api.send(draft);
      await this.queue.remove(id);
      this.settle(id, { kind: 'sent' });
      return true;
    } catch (error: unknown) {
      if (error instanceof RejectedSendError) {
        // Réessayer ne changerait rien : on déplace le contact parmi les refus (une seule transaction).
        await this.queue.moveToRejected({ draft, reason: error.message, rejectedAt: new Date().toISOString() });
        await this.refreshRejected();
        this.settle(id, { kind: 'rejected', reason: error.message, clientCaptureId: id });
        return true;
      }
      return false; // passager : le contact reste en file
    } finally {
      await this.refreshPending();
    }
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