package com.eventspark.leadcapture.application;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase;
import com.eventspark.leadcapture.port.in.FindContactUseCase;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import com.eventspark.leadcapture.port.out.CrmPort;

import java.util.Optional;

/**
 * Implémentation du use case. Ne dépend que des PORTS (interfaces), jamais
 * des adaptateurs concrets : c'est ce qui permet de la tester avec de faux
 * ports en mémoire, sans Spring ni Postgres ni Salesforce (voir le test).
 * Volontairement SANS annotation Spring : le bean est déclaré dans
 * config/UseCaseConfig, pour que le cœur reste indépendant du framework
 * (règle vérifiée par HexagonalArchitectureTest).
 */
public class ContactService implements CaptureContactUseCase, FindContactUseCase {

    private final ContactRepositoryPort repository;
    private final CrmPort crm;

    public ContactService(ContactRepositoryPort repository, CrmPort crm) {
        this.repository = repository;
        this.crm = crm;
    }

    @Override
    public Contact capture(CaptureCommand command) {
        Contact contact = Contact.capture(command.firstName(), command.lastName(), command.email(), command.company());
        Contact saved = repository.save(contact);
        // Pattern outbox simplifié : dans la vraie archi, ce push serait asynchrone
        // (Cloud Scheduler / outbox table). Ici, synchrone pour rester lisible.
        crm.pushLead(saved);
        return saved;
    }

    @Override
    public Optional<Contact> findById(ContactId id) {
        return repository.findById(id);
    }
}
