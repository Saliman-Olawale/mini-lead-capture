/** Ce que l'utilisateur saisit. */
export interface ContactInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly company?: string;
}

/**
 * Un contact saisi sur l'appareil, pas encore confirmé par le hub.
 * Il peut attendre dans IndexedDB tant que le réseau est coupé.
 */
export interface ContactDraft extends ContactInput{
 /** Identifiant généré sur l'appareil (UUID) : clé IndexedDB et future clé d'idempotence. */
  readonly clientCaptureId: string;
  /** Moment de la saisie, au format ISO 8601. */
  readonly capturedAt: string;
}
export interface RejectedCapture {
  readonly draft: ContactDraft;
  readonly reason: string;
  /** Moment du refus, au format ISO 8601 : sert à trier la liste. */
  readonly rejectedAt: string;
}

/**
 * Fabrique un nouveau brouillon à partir de ce que l'utilisateur a saisi.
 * Équivalent de Contact.capture(...) côté Java.
 */
export function newDraft(input: ContactInput): ContactDraft {
  return {
    ...input,
    clientCaptureId: crypto.randomUUID(),
    capturedAt: new Date().toISOString(),
  };
}
