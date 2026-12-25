import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { TimeoutError, firstValueFrom, timeout } from 'rxjs';
import { ContactDraft } from './contact';

/**
 * Port de sortie : envoyer un contact au hub.
 * En cas d'échec, lève TransientSendError (réessayable) ou RejectedSendError (définitif).
 */
export abstract class ContactApiPort {
  abstract send(draft: ContactDraft): Promise<void>;
}

/**
 * Échec passager : on pourra réessayer.
 * `origin` dit QUI a échoué : 'unreachable' = rien n'est arrivé au hub (réseau, passerelle, délai) ;
 * 'server' = le hub a répondu en erreur pour CE contact (5xx, 429...).
 */
export class TransientSendError extends Error {
  override readonly name = 'TransientSendError';

  constructor(message: string, readonly origin: 'unreachable' | 'server' = 'unreachable') {
    super(message);
  }
}

/** Le hub a refusé le contact (données invalides) : réessayer ne changera rien. */
export class RejectedSendError extends Error {
  override readonly name = 'RejectedSendError';

  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Ce que le hub attend : uniquement ces trois champs (voir ContactRequest côté Java). */
interface ContactRequest {
    /** Clé d'idempotence : un renvoi du même brouillon ne crée ni doublon ni second Lead. */
  clientCaptureId: string;
  firstName: string;
  lastName: string;
  email: string;
  company?: string;
}

const SEND_TIMEOUT_MS = 10_000;
/** 408 = délai dépassé côté serveur, 429 = trop de requêtes : ce sont des échecs passagers. */
const RETRYABLE_STATUSES = new Set([408, 429]);

/** Adaptateur de sortie : implémentation du port avec HttpClient. */
@Injectable()
export class HttpContactApi extends ContactApiPort {

  private readonly http = inject(HttpClient);

  override async send(draft: ContactDraft): Promise<void> {
    const body: ContactRequest = {
      clientCaptureId: draft.clientCaptureId,
      firstName: draft.firstName,
      lastName: draft.lastName,
      email: draft.email,
      company: draft.company,
    };
    try {
      await firstValueFrom(
        this.http.post<void>('/api/contacts', body).pipe(timeout(SEND_TIMEOUT_MS)),
      );
    } catch (error: unknown) {
      throw toSendError(error);
    }
  }
}

/** Classe chaque échec : passager (on garde le contact en file) ou définitif (on prévient). */
/** Classe chaque échec : passager (on garde le contact en file) ou définitif (on prévient). */
function toSendError(error: unknown): Error {
  if (error instanceof TimeoutError) {
    // Aucune réponse : on ne sait pas si le hub a reçu la requête, donc ce n'est pas la faute du contact.
    return new TransientSendError("Le hub n'a pas répondu à temps.", 'unreachable');
  }
  if (error instanceof HttpErrorResponse) {
    // Le hub répond toujours en JSON avec un champ "status" (ProblemDetail ou erreur Spring Boot).
    // Un proxy ou une passerelle en panne (502, 504) non : dans ce cas, le hub n'a rien reçu.
    const answeredByHub = typeof error.error?.status === 'number';
    if (error.status === 0 || (error.status >= 500 && !answeredByHub)) {
      return new TransientSendError('Hub injoignable pour le moment.', 'unreachable');
    }
    if (error.status >= 500 || RETRYABLE_STATUSES.has(error.status)) {
      return new TransientSendError(error.error?.detail ?? `Hub indisponible (statut ${error.status}).`, 'server');
    }
    // 4xx : refus du hub. On reprend son message ProblemDetail ("detail") s'il existe.
    return new RejectedSendError(error.error?.detail ?? `Contact refusé (statut ${error.status}).`, error.status);
  }
  // Cas imprévu : on le traite comme passager pour ne JAMAIS perdre un contact.
  return new TransientSendError("Erreur inattendue pendant l'envoi.");
}