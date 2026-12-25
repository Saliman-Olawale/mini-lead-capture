package com.eventspark.leadcapture.adapter.out.persistence;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.domain.CrmStatus;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Intégration de composants (ISTQB) : adaptateur JPA + vrai PostgreSQL en conteneur
 * + migrations Flyway V1 puis V2. Docker doit tourner sur la machine (ou le runner CI).
 */
@SpringBootTest
@Testcontainers
class JpaContactRepositoryAdapterIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18");

    @Autowired
    private ContactRepositoryPort repository;

    @Test
    void un_contact_sauvegarde_est_relu_a_l_identique() {
        Contact contact = Contact.capture(ContactId.newId(),"Ada", "Lovelace", "ada@example.com", null);

        repository.save(contact);

        Contact relu = repository.findById(contact.id()).orElseThrow();
        assertEquals("Ada", relu.firstName());
        assertEquals("Lovelace", relu.lastName());
        assertEquals("ada@example.com", relu.email());
        assertEquals("[Not provided]", relu.company());
    }

    @Test
    void le_statut_crm_est_mis_a_jour_sur_la_meme_ligne() {
        Contact contact = repository.save(Contact.capture(ContactId.newId(), "Ada", "Lovelace", "ada@example.com", null));

        repository.save(contact.markSynced("00Q000000000001AAA"));

        Contact relu = repository.findById(contact.id()).orElseThrow();
        assertEquals(CrmStatus.SYNCED, relu.crmStatus());
        assertEquals("00Q000000000001AAA", relu.crmReference());
    }
}