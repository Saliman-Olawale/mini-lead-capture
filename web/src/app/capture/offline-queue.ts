import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';
import { ContactDraft, RejectedCapture } from './contact';

/**
 * Port de sortie : ce dont le use case a besoin, sans savoir que c'est IndexedDB.
 * Classe abstraite (et non interface) car Angular s'en sert comme clé d'injection.
 */
export abstract class OfflineQueuePort {
  /** Met un brouillon en file. Avec `replacing`, retire aussi ce refus, dans la même transaction. */
  abstract enqueue(draft: ContactDraft, replacing?: string): Promise<void>;
  abstract getAll(): Promise<ContactDraft[]>;
  abstract remove(clientCaptureId: string): Promise<void>;
  abstract count(): Promise<number>;

   /** Sort un brouillon de la file et le range parmi les refus, en une seule transaction. */
  abstract moveToRejected(rejected: RejectedCapture): Promise<void>;
  abstract getRejected(): Promise<RejectedCapture[]>;
  abstract removeRejected(clientCaptureId: string): Promise<void>;
}

/** Schéma typé de la base : un magasin "outbox", avec un index sur la date de saisie. */
interface CaptureDb extends DBSchema {
  outbox: {
    key: string;                               // clientCaptureId
    value: ContactDraft;
    indexes: { 'by-capturedAt': string };      // permet une lecture déjà triée
  };
  rejected: {
    key: string;                                // draft.clientCaptureId
    value: RejectedCapture;
    indexes: { 'by-rejectedAt': string };
  };
}

const DB_NAME = 'lead-capture';
const DB_VERSION = 2;
const OUTBOX = 'outbox';
const REJECTED = 'rejected';
const BY_CAPTURED_AT = 'by-capturedAt';
const BY_REJECTED_AT = 'by-rejectedAt';

/** Adaptateur de sortie : implémentation du port avec IndexedDB (bibliothèque idb). */
@Injectable()
export class IndexedDbOfflineQueue extends OfflineQueuePort {

  private dbPromise: Promise<IDBPDatabase<CaptureDb>> | null = null;

  /** Ouvre la base au premier besoin, puis réutilise la même connexion. */
  private db(): Promise<IDBPDatabase<CaptureDb>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<CaptureDb>(DB_NAME, DB_VERSION, {
        // Migrations, comme Flyway : chaque bloc ne s'exécute qu'une fois, dans l'ordre.
        upgrade(db, oldVersion) {
          if (oldVersion < 1) {
            const store = db.createObjectStore(OUTBOX, { keyPath: 'clientCaptureId' });
            store.createIndex(BY_CAPTURED_AT, 'capturedAt');
          }
           if (oldVersion < 2) {
            // v2 : les refus sont conservés sur l'appareil (avant : en mémoire, perdus au rechargement).
            const rejected = db.createObjectStore(REJECTED, { keyPath: 'draft.clientCaptureId' });
            rejected.createIndex(BY_REJECTED_AT, 'rejectedAt');
          }
        },
        // Un autre onglet demande une version plus récente : on libère la base.
        blocking: () => this.close(),
        // Le navigateur a fermé la base de force : on rouvrira au prochain appel.
        terminated: () => { this.dbPromise = null; },
      }).catch((error: unknown) => {
        this.dbPromise = null;   // ne jamais garder un échec en cache : on retentera
        throw error;
      });
    }
    return this.dbPromise;
  }

  private close(): void {
    void this.dbPromise?.then((db) => db.close());
    this.dbPromise = null;
  }

  override async enqueue(draft: ContactDraft, replacing?: string): Promise<void> {
    const db = await this.db();

    if (replacing === undefined) {
      await db.put(OUTBOX, draft);
      return;
    }

    // Correction d'un refus : le nouveau brouillon et la disparition de l'ancien refus sont indissociables.
    const tx = db.transaction([OUTBOX, REJECTED], 'readwrite');
    await Promise.all([
      tx.objectStore(OUTBOX).put(draft),
      tx.objectStore(REJECTED).delete(replacing),
      tx.done,
    ]);
  }

  /** Lecture via l'index : la base renvoie directement du plus ancien au plus récent. */
  override async getAll(): Promise<ContactDraft[]> {
    return (await this.db()).getAllFromIndex(OUTBOX, BY_CAPTURED_AT);
  }

  override async remove(clientCaptureId: string): Promise<void> {
    await (await this.db()).delete(OUTBOX, clientCaptureId);
  }

  override async count(): Promise<number> {
    return (await this.db()).count(OUTBOX);
  }

  override async moveToRejected(rejected: RejectedCapture): Promise<void> {
    const tx = (await this.db()).transaction([OUTBOX, REJECTED], 'readwrite');
    await Promise.all([
      tx.objectStore(OUTBOX).delete(rejected.draft.clientCaptureId),
      tx.objectStore(REJECTED).put(rejected),
      tx.done,
    ]);
  }

  override async getRejected(): Promise<RejectedCapture[]> {
    return (await this.db()).getAllFromIndex(REJECTED, BY_REJECTED_AT);
  }

  override async removeRejected(clientCaptureId: string): Promise<void> {
    await (await this.db()).delete(REJECTED, clientCaptureId);
  }
  
}