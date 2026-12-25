package com.eventspark.leadcapture.adapter.out.persistence;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Adaptateur de sortie : implémente le port ContactRepositoryPort avec
 * Spring Data JPA / PostgreSQL. C'est le SEUL endroit du code qui sait
 * que la persistance est du JPA.
 */
@Component
public class JpaContactRepositoryAdapter implements ContactRepositoryPort {

    private final SpringDataContactRepository jpaRepository;

    public JpaContactRepositoryAdapter(SpringDataContactRepository jpaRepository) {
        this.jpaRepository = jpaRepository;
    }

    @Override
    public Contact save(Contact contact) {
       
        jpaRepository.save(toEntity(contact));
        return contact;
    }

    @Override
    public Optional<Contact> findById(ContactId id) {
        return jpaRepository.findById(id.value()).map(JpaContactRepositoryAdapter::toDomain);
    }

    private static ContactEntity toEntity(Contact c) {
        return new ContactEntity(c.id().value(), c.firstName(), c.lastName(), c.email(),
                                 c.company(), c.capturedAt(),c.crmStatus(), c.crmReference());
    }

    private static Contact toDomain(ContactEntity e) {
        return new Contact(ContactId.of(e.getId()), e.getFirstName(), e.getLastName(),
                e.getEmail(), e.getCompany(), e.getCapturedAt(),e.getCrmStatus(), e.getCrmReference());
    }
}
