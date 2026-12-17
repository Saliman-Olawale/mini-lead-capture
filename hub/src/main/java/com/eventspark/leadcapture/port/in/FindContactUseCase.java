package com.eventspark.leadcapture.port.in;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;

import java.util.Optional;

/**
 * Port d'entrée : ce que le monde extérieur peut demander au domaine
 * pour consulter un contact déjà capturé.
 */
public interface FindContactUseCase {

    Optional<Contact> findById(ContactId id);
}