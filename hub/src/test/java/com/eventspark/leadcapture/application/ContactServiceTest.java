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

/** Test unitaire pur : aucun Spring, aucune base, aucun réseau. */
class ContactServiceTest {

    private static class InMemoryContactRepository implements ContactRepositoryPort {
        final Map<ContactId, Contact> store = new HashMap<>();
        @Override public Contact save(Contact contact) { store.put(contact.id(), contact); return contact; }
        @Override public Optional<Contact> findById(ContactId id) { return Optional.ofNullable(store.get(id)); }
    }

    private static class SpyCrm implements CrmPort {
        Contact lastPushed;
        @Override public String pushLead(Contact contact) { this.lastPushed = contact; return "fake-id"; }
    }

    private final InMemoryContactRepository repository = new InMemoryContactRepository();
    private final SpyCrm crm = new SpyCrm();
    private final ContactService service = new ContactService(repository, crm);

    private static CaptureCommand ada() {
        return new CaptureCommand("Ada", "Lovelace", "ada@example.com", "Analytical Engines");
    }

    @Test
    void capture_sauvegarde_puis_pousse_au_crm_avec_prenom_et_nom() {
        Contact result = service.capture(ada());

        assertTrue(repository.findById(result.id()).isPresent());
        assertEquals("Ada", crm.lastPushed.firstName());
        assertEquals("Lovelace", crm.lastPushed.lastName());
    }

    @Test
    void capture_retire_les_espaces_superflus() {
        Contact result = service.capture(new CaptureCommand("  Ada ", " Lovelace  ", " ada@example.com ", null));

        assertEquals("Ada", result.firstName());
        assertEquals("Lovelace", result.lastName());
        assertEquals("ada@example.com", result.email());
    }

    @Test
    void capture_sans_societe_utilise_la_valeur_par_defaut() {
        Contact result = service.capture(new CaptureCommand("Grace", "Hopper", "grace@example.com", null));

        assertEquals("[Not provided]", result.company());
    }

    @Test
    void capture_sans_prenom_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(" ", "Lovelace", "ada@example.com", "Acme")));
    }

    @Test
    void capture_sans_nom_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("Ada", null, "ada@example.com", "Acme")));
    }

    @Test
    void capture_sans_email_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("Sans", "Email", "", "Acme")));
    }

    @Test
    void capture_avec_un_email_sans_extension_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("Ada", "Lovelace", "sample@gmail", "Acme")));
    }

    @Test
    void une_capture_rejetee_n_est_ni_sauvegardee_ni_poussee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand("", "Lovelace", "ada@example.com", null)));

        assertTrue(repository.store.isEmpty());
        assertNull(crm.lastPushed);
    }

    @Test
    void findById_renvoie_le_contact_enregistre() {
        Contact saved = service.capture(ada());

        Optional<Contact> found = service.findById(saved.id());

        assertTrue(found.isPresent());
        assertEquals("Lovelace", found.get().lastName());
    }

    @Test
    void findById_renvoie_vide_pour_un_id_inconnu() {
        assertTrue(service.findById(ContactId.newId()).isEmpty());
    }
}