package com.eventspark.leadcapture.application;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase;
import com.eventspark.leadcapture.port.in.FindContactUseCase;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import com.eventspark.leadcapture.port.out.CrmPort;
import com.eventspark.leadcapture.port.out.CrmRejectedException;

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

       /**
     * Idempotent : rejouer la même capture (même clientCaptureId) ne crée ni nouvelle ligne,
     * ni second Lead. En cas de rejeu, ce sont les données déjà enregistrées qui comptent.
     */
    @Override
    public Contact capture(CaptureCommand command) {
        Contact contact = repository.findById(command.id())
                .orElseGet(() -> repository.save(Contact.capture(
                        command.id(), command.firstName(), command.lastName(), command.email(), command.company())));

        if (contact.isSynced()) {
            return contact;   // rejeu d'une capture déjà dans le CRM : on ne repousse pas
        }
        // Une CrmUnavailableException remonte telle quelle : le contact reste PENDING et le front réessaiera.
        try {
            return repository.save(contact.markSynced(crm.pushLead(contact)));
        } catch (CrmRejectedException e) {
            repository.save(contact.markRejected());   // le refus est tracé : plus de ligne « orpheline »
            throw e;
        }
    }

    @Override
    public Optional<Contact> findById(ContactId id) {
        return repository.findById(id);
    }
}
