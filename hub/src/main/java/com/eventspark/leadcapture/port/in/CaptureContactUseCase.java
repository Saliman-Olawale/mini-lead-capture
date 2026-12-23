package com.eventspark.leadcapture.port.in;

import com.eventspark.leadcapture.domain.Contact;

/**
 * Port d'entrée (driving port) : ce que le monde extérieur (REST, CLI, un futur
 * job batch...) peut demander au domaine. Aucun adaptateur d'entrée ne doit
 * contourner cette interface pour aller taper directement l'application.
 */
public interface CaptureContactUseCase {

    Contact capture(CaptureCommand command);

    record CaptureCommand(String firstName, String lastName, String email, String company) {}
}