import 'fake-indexeddb/auto';                 // installe un faux IndexedDB global
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContactDraft, RejectedCapture } from './contact';
import { IndexedDbOfflineQueue } from './offline-queue';

/** Fabrique un brouillon de test, avec une date de saisie contrôlée. */
function draft(id: string, capturedAt: string): ContactDraft {
  return { clientCaptureId: id, firstName: 'Contact', lastName: id, email: `${id}@example.com`, capturedAt };
}

function rejection(id: string, at: string): RejectedCapture {
  return { draft: draft(id, at), reason: 'email invalide', rejectedAt: at };
}

describe('IndexedDbOfflineQueue', () => {
  let queue: IndexedDbOfflineQueue;

  beforeEach(() => {
    // Une base vierge pour chaque test : aucun test ne dépend d'un autre.
    globalThis.indexedDB = new IDBFactory();
    queue = new IndexedDbOfflineQueue();
  });

  describe('file d’envoi', () => {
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

  describe('refus', () => {
    it('déplace un brouillon de la file vers les refus', async () => {
      await queue.enqueue(draft('a', '2026-12-21T10:00:00.000Z'));

      await queue.moveToRejected(rejection('a', '2026-12-21T10:01:00.000Z'));

      expect(await queue.count()).toBe(0);
      expect((await queue.getRejected()).map((r) => r.draft.clientCaptureId)).toEqual(['a']);
    });

    it('conserve les refus après un rechargement de page', async () => {
      await queue.moveToRejected(rejection('a', '2026-12-21T10:01:00.000Z'));

      const afterReload = new IndexedDbOfflineQueue();

      expect(await afterReload.getRejected()).toHaveLength(1);
    });

    it('remplace un refus par sa correction en une seule opération', async () => {
      await queue.moveToRejected(rejection('old', '2026-12-21T10:01:00.000Z'));

      await queue.enqueue(draft('new', '2026-12-21T10:05:00.000Z'), 'old');

      expect(await queue.getRejected()).toEqual([]);
      expect((await queue.getAll()).map((d) => d.clientCaptureId)).toEqual(['new']);
    });

    it('supprime un refus à la demande', async () => {
      await queue.moveToRejected(rejection('a', '2026-12-21T10:01:00.000Z'));

      await queue.removeRejected('a');

      expect(await queue.getRejected()).toEqual([]);
    });
  });

  it('migre une base de version 1 sans perdre la file d’envoi', async () => {
    // Arrange : une base créée par l'ANCIENNE version de l'application.
    const v1 = await openDB('lead-capture', 1, {
      upgrade(db) {
        db.createObjectStore('outbox', { keyPath: 'clientCaptureId' }).createIndex('by-capturedAt', 'capturedAt');
      },
    });
    await v1.put('outbox', draft('a', '2026-12-21T10:00:00.000Z'));
    v1.close();

    // Act : la nouvelle version ouvre la base, ce qui déclenche la migration v1 → v2.
    const migrated = new IndexedDbOfflineQueue();

    // Assert
    expect(await migrated.count()).toBe(1);
    expect(await migrated.getRejected()).toEqual([]);
  });
});