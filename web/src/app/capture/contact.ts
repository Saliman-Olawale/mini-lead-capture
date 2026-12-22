/**
 * Un contact saisi sur l'appareil, pas encore confirmé par le hub.
 * Il peut attendre dans IndexedDB tant que le réseau est coupé.
 */
export interface ContactDraft {
  /** Identifiant unique généré sur l'appareil (UUID). Sert de clé dans IndexedDB. */
  clientCaptureId: string;
  fullName: string;
  email: string;
  /** Facultatif : le hub mettra « [Not provided] » s'il est absent. */
  company?: string;
  /** Moment de la saisie, au format ISO 8601 (ex. "2026-12-19T19:21:00.000Z"). */
  capturedAt: string;
}

/**
 * Fabrique un nouveau brouillon à partir de ce que l'utilisateur a saisi.
 * Équivalent de Contact.capture(...) côté Java.
 */
export function newDraft(fullName: string, email: string, company?: string): ContactDraft {
  return {
    clientCaptureId: crypto.randomUUID(),
    fullName,
    email,
    company,
    capturedAt: new Date().toISOString(),
  };
}