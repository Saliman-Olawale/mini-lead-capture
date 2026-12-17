package com.eventspark.leadcapture.port.out;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;

import java.util.Optional;

/**
 * Port de sortie (driven port) vers la persistance. L'application ne sait pas
 * si c'est du Postgres, du H2 ou un fichier JSON derrière : c'est l'affaire
 * de l'adaptateur qui l'implémente (adapter/out/persistence).
 */
public interface ContactRepositoryPort {

    Contact save(Contact contact);

    Optional<Contact> findById(ContactId id);
}
