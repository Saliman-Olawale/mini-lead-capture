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

/** Échec passager (réseau, délai, serveur indisponible) : on pourra réessayer. */
export class TransientSendError extends Error {
  override readonly name = 'TransientSendError';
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
function toSendError(error: unknown): Error {
  if (error instanceof TimeoutError) {
    return new TransientSendError("Le hub n'a pas répondu à temps.");
  }
  if (error instanceof HttpErrorResponse) {
    const passager = error.status === 0 || error.status >= 500 || RETRYABLE_STATUSES.has(error.status);
    if (passager) {
      return new TransientSendError(`Hub indisponible (statut ${error.status}).`);
    }
    // 4xx : refus du hub. On reprend son message ProblemDetail ("detail") s'il existe.
    return new RejectedSendError(error.error?.detail ?? `Contact refusé (statut ${error.status}).`, error.status);
  }
  // Cas imprévu : on le traite comme passager pour ne JAMAIS perdre un contact.
  return new TransientSendError("Erreur inattendue pendant l'envoi.");
}