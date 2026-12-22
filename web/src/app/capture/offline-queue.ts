import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';
import { ContactDraft } from './contact';

/**
 * Port de sortie : ce dont le use case a besoin, sans savoir que c'est IndexedDB.
 * Classe abstraite (et non interface) car Angular s'en sert comme clé d'injection.
 */
export abstract class OfflineQueuePort {
  abstract enqueue(draft: ContactDraft): Promise<void>;
  abstract getAll(): Promise<ContactDraft[]>;
  abstract remove(clientCaptureId: string): Promise<void>;
  abstract count(): Promise<number>;
}

/** Schéma typé de la base : un magasin "outbox", avec un index sur la date de saisie. */
interface CaptureDb extends DBSchema {
  outbox: {
    key: string;                               // clientCaptureId
    value: ContactDraft;
    indexes: { 'by-capturedAt': string };      // permet une lecture déjà triée
  };
}

const DB_NAME = 'lead-capture';
const DB_VERSION = 1;
const STORE = 'outbox';
const BY_CAPTURED_AT = 'by-capturedAt';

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
            const store = db.createObjectStore(STORE, { keyPath: 'clientCaptureId' });
            store.createIndex(BY_CAPTURED_AT, 'capturedAt');
          }
          // if (oldVersion < 2) { ...prochaine migration... }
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

  override async enqueue(draft: ContactDraft): Promise<void> {
    await (await this.db()).put(STORE, draft);
  }

  /** Lecture via l'index : la base renvoie directement du plus ancien au plus récent. */
  override async getAll(): Promise<ContactDraft[]> {
    return (await this.db()).getAllFromIndex(STORE, BY_CAPTURED_AT);
  }

  override async remove(clientCaptureId: string): Promise<void> {
    await (await this.db()).delete(STORE, clientCaptureId);
  }

  override async count(): Promise<number> {
    return (await this.db()).count(STORE);
  }
}