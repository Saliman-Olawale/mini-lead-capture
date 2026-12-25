package com.eventspark.leadcapture.application;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.domain.CrmStatus;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase.CaptureCommand;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import com.eventspark.leadcapture.port.out.CrmPort;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmRejectedException.Reason;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;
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
        int calls;
        RuntimeException failure;   // null = le CRM accepte
        @Override public String pushLead(Contact contact) {
            calls++;
            lastPushed = contact;
            if (failure != null) throw failure;
            return "00Q-fake";
        }
    }

    private final InMemoryContactRepository repository = new InMemoryContactRepository();
    private final SpyCrm crm = new SpyCrm();
    private final ContactService service = new ContactService(repository, crm);

    private static CaptureCommand ada() {
        return new CaptureCommand(ContactId.newId(),"Ada", "Lovelace", "ada@example.com", "Analytical Engines");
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
        Contact result = service.capture(new CaptureCommand(ContactId.newId(),"  Ada ", " Lovelace  ", " ada@example.com ", null));

        assertEquals("Ada", result.firstName());
        assertEquals("Lovelace", result.lastName());
        assertEquals("ada@example.com", result.email());
    }

    @Test
    void capture_sans_societe_utilise_la_valeur_par_defaut() {
        Contact result = service.capture(new CaptureCommand(ContactId.newId(),"Grace", "Hopper", "grace@example.com", null));

        assertEquals("[Not provided]", result.company());
    }

    @Test
    void capture_sans_prenom_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId()," ", "Lovelace", "ada@example.com", "Acme")));
    }

    @Test
    void capture_sans_nom_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId(),"Ada", null, "ada@example.com", "Acme")));
    }

    @Test
    void capture_sans_email_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId(),"Sans", "Email", "", "Acme")));
    }

    @Test
    void capture_avec_un_email_sans_extension_est_rejetee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId(),"Ada", "Lovelace", "sample@gmail", "Acme")));
    }

    @Test
    void une_capture_rejetee_n_est_ni_sauvegardee_ni_poussee() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId(),"", "Lovelace", "ada@example.com", null)));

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

        @Test
    void rejouer_une_capture_synchronisee_ne_cree_rien_et_ne_repousse_pas() {
        CaptureCommand command = ada();
        Contact first = service.capture(command);

        Contact replay = service.capture(command);

        assertEquals(first.id(), replay.id());
        assertEquals(1, repository.store.size());
        assertEquals(1, crm.calls);
        assertEquals(CrmStatus.SYNCED, replay.crmStatus());
    }

    @Test
    void crm_indisponible_laisse_le_contact_en_attente_puis_le_rejeu_le_synchronise() {
        CaptureCommand command = ada();
        crm.failure = new CrmUnavailableException("Salesforce indisponible", null);
        assertThrows(CrmUnavailableException.class, () -> service.capture(command));
        assertEquals(CrmStatus.PENDING, repository.findById(command.id()).orElseThrow().crmStatus());

        crm.failure = null;
        Contact replay = service.capture(command);

        assertEquals(CrmStatus.SYNCED, replay.crmStatus());
        assertEquals("00Q-fake", replay.crmReference());
        assertEquals(1, repository.store.size());
    }

    @Test
    void un_refus_du_crm_est_trace_en_base() {
        CaptureCommand command = ada();
        crm.failure = new CrmRejectedException(Reason.INVALID_DATA, "STRING_TOO_LONG");

        assertThrows(CrmRejectedException.class, () -> service.capture(command));

        assertEquals(CrmStatus.REJECTED, repository.findById(command.id()).orElseThrow().crmStatus());
    }

    @Test
    void une_commande_sans_identifiant_est_impossible() {
        assertThrows(IllegalArgumentException.class,
                () -> new CaptureCommand(null, "Ada", "Lovelace", "ada@example.com", null));
    }

    @Test
    void un_prenom_de_40_caracteres_est_accepte() {
        Contact result = service.capture(new CaptureCommand(ContactId.newId(), "A".repeat(40), "Lovelace", "ada@example.com", null));

        assertEquals(40, result.firstName().length());
    }

    @Test
    void un_prenom_de_41_caracteres_est_rejete() {
        assertThrows(IllegalArgumentException.class,
                () -> service.capture(new CaptureCommand(ContactId.newId(), "A".repeat(41), "Lovelace", "ada@example.com", null)));
    }
}