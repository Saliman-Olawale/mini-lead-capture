# Notes pour la PWA Angular (dossier web/, à générer chez vous)

Versions alignées sur CaptureAnywhere : **Angular 22**, **Node.js 26 LTS**
(Angular 22 accepte Node ^22.22.3, ^24.15.0 ou ^26.0.0), tests **Vitest**,
E2E **Playwright**.

## Génération (depuis la racine du dépôt)

```bash
node --version                 # v26.x
npm install -g @angular/cli@22
ng new web --style=scss --ssr=false --skip-git   # crée le dossier web/
cd web
ng add @angular/pwa            # manifeste + service worker
npm install idb                # IndexedDB avec une API à base de promesses
npm init playwright@latest     # tests E2E (dossier e2e/ ou tests/)
```

Vérifiez dans `angular.json` que le builder de test est bien Vitest
(`@angular/build:unit-test`) ; sinon, suivez le guide officiel de migration
vers Vitest.

## Logique hexagonale côté front aussi

- **Port de sortie** : interface `ContactSyncPort` (envoyer un contact au hub).
- **Adaptateur en ligne** : `HttpContactSyncAdapter` (`POST /api/contacts`).
- **Adaptateur hors ligne** : `IndexedDbQueueAdapter` (file IndexedDB, rejouée au retour du réseau).
- Un `ContactSyncService` choisit l'un ou l'autre ; les composants ne connaissent que le service.

## Exemple minimal de file IndexedDB (`indexed-db-queue.ts`)

```ts
import { openDB, DBSchema } from 'idb';

export interface QueuedContact {
  clientCaptureId: string;   // UUID généré sur l'appareil (idempotence, comme ADR-004)
  fullName: string;
  email: string;
  company: string;
  capturedAt: string;
}

interface QueueDb extends DBSchema {
  outbox: { key: string; value: QueuedContact };
}

const dbPromise = openDB<QueueDb>('lead-capture', 1, {
  upgrade(db) {
    db.createObjectStore('outbox', { keyPath: 'clientCaptureId' });
  },
});

export async function enqueue(contact: QueuedContact): Promise<void> {
  const db = await dbPromise;
  await db.put('outbox', contact);
}

export async function drainQueue(send: (c: QueuedContact) => Promise<void>): Promise<void> {
  const db = await dbPromise;
  for (const contact of await db.getAll('outbox')) {
    await send(contact);                       // en cas d'erreur, on s'arrête : la file reste intacte
    await db.delete('outbox', contact.clientCaptureId);
  }
}
```

## Points d'attention (repris de l'audit CaptureAnywhere)

- **Pas de Background Sync sur iOS** : rejouer la file sur `online` et au
  retour au premier plan (`visibilitychange`).
- **Lighthouse n'a plus de catégorie PWA** : vérifier le manifeste et le
  service worker directement (onglet Application des DevTools, ou un test
  Playwright), pas un « score PWA ».
- **Scénario E2E à écrire avec Playwright** : `context.setOffline(true)`,
  capturer 3 contacts, `context.setOffline(false)`, vérifier qu'ils arrivent
  au hub sans doublon.
