import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptureService, RETRY_DELAYS_MS, MAX_SERVER_ATTEMPTS } from './capture.service';
import { ContactDraft, ContactInput, RejectedCapture } from './contact';
import { ContactApiPort, RejectedSendError, TransientSendError } from './contact-api';
import { OfflineQueuePort } from './offline-queue';

const ADA: ContactInput = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' };
const GRACE: ContactInput = { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com' };

/** Faux adaptateur de file, en mémoire (équivalent d'InMemoryContactRepository côté Java). */
class InMemoryQueue extends OfflineQueuePort {
  readonly items = new Map<string, ContactDraft>();
  readonly rejectedItems = new Map<string, RejectedCapture>();

  override async enqueue(d: ContactDraft, replacing?: string): Promise<void> {
    this.items.set(d.clientCaptureId, d);
    if (replacing !== undefined) this.rejectedItems.delete(replacing);
  }
  override async getAll(): Promise<ContactDraft[]> {
    return [...this.items.values()].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }
  override async remove(id: string): Promise<void> { this.items.delete(id); }
  override async count(): Promise<number> { return this.items.size; }

  override async moveToRejected(r: RejectedCapture): Promise<void> {
    this.items.delete(r.draft.clientCaptureId);
    this.rejectedItems.set(r.draft.clientCaptureId, r);
  }
  override async getRejected(): Promise<RejectedCapture[]> {
    return [...this.rejectedItems.values()].sort((a, b) => a.rejectedAt.localeCompare(b.rejectedAt));
  }
  override async removeRejected(id: string): Promise<void> { this.rejectedItems.delete(id); }
}

/** Faux adaptateur d'API, dont on choisit la réponse dans chaque test. */
/** Faux adaptateur d'API, dont on choisit la réponse dans chaque test. */
class ScriptedApi extends ContactApiPort {
  readonly sent: ContactDraft[] = [];
  next: 'ok' | 'transient' | 'rejected' = 'ok';
  /** Emails pour lesquels le hub répond toujours en erreur serveur (ex. 500 de l'Apex). */
  readonly serverFailsFor = new Set<string>();

  override async send(d: ContactDraft): Promise<void> {
    if (this.next === 'transient') throw new TransientSendError('réseau coupé');   // 'unreachable'
    if (this.next === 'rejected') throw new RejectedSendError('email invalide', 422);
    if (this.serverFailsFor.has(d.email)) throw new TransientSendError('CRM momentanément indisponible', 'server');
    this.sent.push(d);
  }
}

describe('CaptureService', () => {
  let queue: InMemoryQueue;
  let api: ScriptedApi;

  function createService(): CaptureService {
    TestBed.configureTestingModule({
      providers: [
        { provide: OfflineQueuePort, useValue: queue },
        { provide: ContactApiPort, useValue: api },
      ],
    });
    return TestBed.inject(CaptureService);
  }

  /** Capture refusée, et renvoie l'identifiant du refus créé. */
  async function captureRejected(service: CaptureService): Promise<string> {
    api.next = 'rejected';
    const outcome = await service.capture({ ...ADA, email: 'ada@gmail' });
    if (outcome.kind !== 'rejected') throw new Error('refus attendu');
    return outcome.clientCaptureId;
  }

  beforeEach(() => {
    queue = new InMemoryQueue();
    api = new ScriptedApi();
  });

  afterEach(() => vi.useRealTimers());

  it('envoie le contact et ne laisse rien en file', async () => {
    const service = createService();

    const outcome = await service.capture(ADA);

    expect(outcome).toEqual({ kind: 'sent' });
    expect(api.sent).toHaveLength(1);
    expect(service.pending()).toBe(0);
  });

  it('garde le contact en file quand le réseau est coupé', async () => {
    api.next = 'transient';
    const service = createService();

    const outcome = await service.capture(ADA);

    expect(outcome).toEqual({ kind: 'queued' });
    expect(service.pending()).toBe(1);
  });

  it('range un contact refusé parmi les refus, hors de la file d’envoi', async () => {
    const service = createService();

    const id = await captureRejected(service);

    expect(service.pending()).toBe(0);
    expect(service.rejected().map((r) => r.draft.clientCaptureId)).toEqual([id]);
    expect(queue.rejectedItems.has(id)).toBe(true);   // bien écrit dans la file, pas seulement à l'écran
  });

  it('retrouve les refus après un rechargement de l’application', async () => {
    await captureRejected(createService());
    TestBed.resetTestingModule();                      // simule la fermeture de l'application

    const reloaded = createService();

    await vi.waitFor(() => expect(reloaded.rejected()).toHaveLength(1));
  });

  it('une correction remplace le refus et part au hub', async () => {
    const service = createService();
    const id = await captureRejected(service);

    api.next = 'ok';
    const outcome = await service.capture({ ...ADA, email: 'ada@gmail.com' }, id);

    expect(outcome).toEqual({ kind: 'sent' });
    expect(service.rejected()).toEqual([]);
    expect(api.sent.map((d) => d.email)).toEqual(['ada@gmail.com']);
  });

  it('supprime un refus à la demande', async () => {
    const service = createService();
    const id = await captureRejected(service);

    await service.dismissRejected(id);

    expect(service.rejected()).toEqual([]);
    expect(queue.rejectedItems.size).toBe(0);
  });

  it('renvoie les contacts en attente, dans l’ordre, au retour du réseau', async () => {
    api.next = 'transient';
    const service = createService();
    await service.capture(ADA);
    await service.capture(GRACE);

    api.next = 'ok';
    window.dispatchEvent(new Event('online'));
    await service.drain();

    expect(api.sent.map((d) => d.lastName)).toEqual(['Lovelace', 'Hopper']);
    expect(service.pending()).toBe(0);
  });

  it('réessaie tout seul après le premier délai', async () => {
    vi.useFakeTimers();
    api.next = 'transient';
    const service = createService();
    await service.capture(ADA);

    api.next = 'ok';
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    await service.drain();

    expect(api.sent).toHaveLength(1);
  });


  it('une erreur serveur sur un contact ne bloque pas les suivants', async () => {
    api.serverFailsFor.add(ADA.email);
    const service = createService();

    const first = await service.capture(ADA);
    const second = await service.capture(GRACE);

    expect(first).toEqual({ kind: 'queued' });
    expect(second).toEqual({ kind: 'sent' });
    expect(api.sent.map((d) => d.lastName)).toEqual(['Hopper']);
    expect(service.pending()).toBe(1);   // seule Ada reste en file
  });

  it(`après ${MAX_SERVER_ATTEMPTS} erreurs serveur, le contact passe dans les refus`, async () => {
    api.serverFailsFor.add(ADA.email);
    const service = createService();
    await service.capture(ADA);                                         // tentative 1

    for (let i = 1; i < MAX_SERVER_ATTEMPTS; i++) await service.drain(); // tentatives 2 à 5

    expect(service.pending()).toBe(0);
    expect(service.rejected()).toHaveLength(1);
    expect(service.rejected()[0].reason).toContain(`${MAX_SERVER_ATTEMPTS} tentatives`);
  });

  it('un réseau coupé ne compte jamais comme une tentative', async () => {
    api.next = 'transient';
    const service = createService();
    await service.capture(ADA);

    for (let i = 0; i < MAX_SERVER_ATTEMPTS * 2; i++) await service.drain();

    expect(service.rejected()).toEqual([]);
    expect(service.pending()).toBe(1);   // toujours en file, il partira au retour du réseau
  });
});