package com.eventspark.leadcapture.application;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase.CaptureCommand;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import com.eventspark.leadcapture.port.out.CrmPort;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Test "niveau unitaire" pur : aucun Spring, aucune base, aucun réseau.
 * C'est l'intérêt direct de l'hexagonal pour une démarche ISTQB : on isole
 * la logique métier et on contrôle exactement ses cas limites (email vide,
 * société absente...).
 */
class ContactServiceTest {

    /** Faux port de repository, en mémoire, écrit à la main (pas de Mockito nécessaire). */
    private static class InMemoryContactRepository implements ContactRepositoryPort {
        final Map<ContactId, Contact> store = new HashMap<>();
        @Override public Contact save(Contact contact) { store.put(contact.id(), contact); return contact; }
        @Override public Optional<Contact> findById(ContactId id) { return Optional.ofNullable(store.get(id)); }
    }

    /** Faux port CRM qui enregistre juste le dernier contact reçu. */
    private static class SpyCrm implements CrmPort {
        Contact lastPushed;
        @Override public String pushLead(Contact contact) { this.lastPushed = contact; return "fake-id"; }
    }

    @Test
    void capture_sauvegarde_puis_pousse_au_crm() {
        InMemoryContactRepository repository = new InMemoryContactRepository();
        SpyCrm crm = new SpyCrm();
        ContactService service = new ContactService(repository, crm);

        Contact result = service.capture(new CaptureCommand("Ada Lovelace", "ada@example.com", "Analytical Engines"));

        assertTrue(repository.findById(result.id()).isPresent());
        assertEquals("ada@example.com", crm.lastPushed.email());
    }

    @Test
    void capture_sans_societe_utilise_la_valeur_par_defaut() {
        ContactService service = new ContactService(new InMemoryContactRepository(), new SpyCrm());

        Contact result = service.capture(new CaptureCommand("Grace Hopper", "grace@example.com", null));

        assertEquals("[Not provided]", result.company());
    }

    @Test
    void capture_sans_email_est_rejetee() {
        ContactService service = new ContactService(new InMemoryContactRepository(), new SpyCrm());

        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("Sans Email", "", "Acme")));
    }

    @Test
    void findById_renvoie_le_contact_enregistre() {
        // Arrange : un service avec un contact déjà capturé
        InMemoryContactRepository repository = new InMemoryContactRepository();
        ContactService service = new ContactService(repository, new SpyCrm());
        Contact saved = service.capture(new CaptureCommand("Ada Lovelace", "ada@example.com", "Analytical Engines"));

        // Act : on le relit par son id
        Optional<Contact> found = service.findById(saved.id());

        // Assert : il est trouvé, avec les bonnes données
        assertTrue(found.isPresent());
        assertEquals("ada@example.com", found.get().email());
    }

    @Test
    void findById_renvoie_vide_pour_un_id_inconnu() {
        ContactService service = new ContactService(new InMemoryContactRepository(), new SpyCrm());

        Optional<Contact> found = service.findById(ContactId.newId());

        assertTrue(found.isEmpty());
    }

    @Test
    void capture_avec_un_email_sans_extension_est_rejetee() {
        ContactService service = new ContactService(new InMemoryContactRepository(), new SpyCrm());

        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("Ada Lovelace", "sample@gmail", "Acme")));
    }
}
