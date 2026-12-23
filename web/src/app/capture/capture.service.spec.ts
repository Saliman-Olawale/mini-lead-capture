import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptureService, RETRY_DELAYS_MS } from './capture.service';
import { ContactDraft, ContactInput } from './contact';
import { ContactApiPort, RejectedSendError, TransientSendError } from './contact-api';
import { OfflineQueuePort } from './offline-queue';

const ADA: ContactInput = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' };
const GRACE: ContactInput = { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com' };

/** Faux adaptateur de file, en mémoire (équivalent d'InMemoryContactRepository côté Java). */
class InMemoryQueue extends OfflineQueuePort {
  readonly items = new Map<string, ContactDraft>();
  override async enqueue(d: ContactDraft): Promise<void> { this.items.set(d.clientCaptureId, d); }
  override async getAll(): Promise<ContactDraft[]> {
    return [...this.items.values()].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }
  override async remove(id: string): Promise<void> { this.items.delete(id); }
  override async count(): Promise<number> { return this.items.size; }
}

/** Faux adaptateur d'API, dont on choisit la réponse dans chaque test. */
class ScriptedApi extends ContactApiPort {
  readonly sent: ContactDraft[] = [];
  next: 'ok' | 'transient' | 'rejected' = 'ok';
  override async send(d: ContactDraft): Promise<void> {
    if (this.next === 'transient') throw new TransientSendError('réseau coupé');
    if (this.next === 'rejected') throw new RejectedSendError('email invalide', 400);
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
    expect(api.sent[0]).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    expect(service.pending()).toBe(0);
  });

  it('garde le contact en file quand le réseau est coupé', async () => {
    api.next = 'transient';
    const service = createService();

    const outcome = await service.capture(ADA);

    expect(outcome).toEqual({ kind: 'queued' });
    expect(service.pending()).toBe(1);
  });

  it('ne remet pas en file un contact refusé et le signale', async () => {
    api.next = 'rejected';
    const service = createService();

    const outcome = await service.capture({ ...ADA, email: 'pas-un-email' });

    expect(outcome).toEqual({ kind: 'rejected', reason: 'email invalide' });
    expect(service.pending()).toBe(0);
    expect(service.rejected()).toHaveLength(1);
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
});