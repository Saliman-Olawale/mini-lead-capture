import 'fake-indexeddb/auto';                 // installe un faux IndexedDB global
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContactDraft } from './contact';
import { IndexedDbOfflineQueue } from './offline-queue';

/** Fabrique un brouillon de test, avec une date de saisie contrôlée. */
function draft(id: string, capturedAt: string): ContactDraft {
  return { clientCaptureId: id, firstName: 'Contact', lastName: id, email: `${id}@example.com`, capturedAt };
}

describe('IndexedDbOfflineQueue', () => {
  let queue: IndexedDbOfflineQueue;

  beforeEach(() => {
    // Une base vierge pour chaque test : aucun test ne dépend d'un autre.
    globalThis.indexedDB = new IDBFactory();
    queue = new IndexedDbOfflineQueue();
  });

  it('renvoie les brouillons du plus ancien au plus récent', async () => {
    await queue.enqueue(draft('b', '2026-12-21T10:05:00.000Z'));
    await queue.enqueue(draft('a', '2026-12-21T10:00:00.000Z'));

    const all = await queue.getAll();

    expect(all.map((d) => d.clientCaptureId)).toEqual(['a', 'b']);
  });

  it('ne crée pas de doublon quand on renvoie le même brouillon', async () => {
    const d = draft('a', '2026-12-21T10:00:00.000Z');

    await queue.enqueue(d);
    await queue.enqueue(d);

    expect(await queue.count()).toBe(1);
  });

  it('retire un brouillon après envoi', async () => {
    await queue.enqueue(draft('a', '2026-12-21T10:00:00.000Z'));

    await queue.remove('a');

    expect(await queue.count()).toBe(0);
  });

  it('conserve les brouillons pour une nouvelle instance (simule un rechargement de page)', async () => {
    await queue.enqueue(draft('a', '2026-12-21T10:00:00.000Z'));

    const afterReload = new IndexedDbOfflineQueue();

    expect(await afterReload.count()).toBe(1);
  });
});