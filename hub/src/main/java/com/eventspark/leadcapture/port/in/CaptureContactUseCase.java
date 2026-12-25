package com.eventspark.leadcapture.port.in;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;

/**
 * Port d'entrée (driving port) : ce que le monde extérieur (REST, CLI, un futur
 * job batch...) peut demander au domaine. Aucun adaptateur d'entrée ne doit
 * contourner cette interface pour aller taper directement l'application.
 */
public interface CaptureContactUseCase {

    Contact capture(CaptureCommand command);

    record CaptureCommand(ContactId id, String firstName, String lastName, String email, String company) {
        /** Commande auto-validée : sans clé d'idempotence, on ne peut garantir l'absence de doublon. */
        public CaptureCommand {
            if (id == null) {
                throw new IllegalArgumentException("clientCaptureId est obligatoire");
            }
        }
    }
}