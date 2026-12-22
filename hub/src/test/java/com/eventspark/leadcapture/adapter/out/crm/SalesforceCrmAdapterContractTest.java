package com.eventspark.leadcapture.adapter.out.crm;
import java.net.http.HttpClient;
import org.springframework.http.client.JdkClientHttpRequestFactory;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;
import com.github.tomakehurst.wiremock.WireMockServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Test de contrat (ISTQB) : on vérifie ce que l'adaptateur ENVOIE à
 * Salesforce et comment il lit la réponse, sans org réelle. WireMock joue
 * le rôle de l'endpoint Apex REST. Serveur démarré à la main (pas
 * d'extension JUnit) pour rester indépendant de la version de JUnit.
 */
class SalesforceCrmAdapterContractTest {

    private WireMockServer salesforce;
    private SalesforceCrmAdapter adapter;

    @BeforeEach
    void start() {
        salesforce = new WireMockServer(options().dynamicPort());
        salesforce.start();
        // On force HTTP/1.1 : WireMock gère mal le passage automatique en HTTP/2 du client JDK.
        HttpClient http11 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        RestClient.Builder builder = RestClient.builder()
                .requestFactory(new JdkClientHttpRequestFactory(http11));
        adapter = new SalesforceCrmAdapter(builder, salesforce.baseUrl(), "test-token");    }

    @AfterEach
    void stop() {
        salesforce.stop();
    }

    @Test
    void envoie_l_external_id_et_le_jeton_puis_lit_le_lead_id() {
        salesforce.stubFor(post("/services/apexrest/contact")
                .willReturn(okJson("""
                        {"leadId":"00Q000000000001AAA","status":"created"}
                        """)));
        Contact contact = Contact.capture("Ada Lovelace", "ada@example.com", "Analytical Engines");

        String leadId = adapter.pushLead(contact);

        assertEquals("00Q000000000001AAA", leadId);
        salesforce.verify(postRequestedFor(urlEqualTo("/services/apexrest/contact"))
                .withHeader("Authorization", equalTo("Bearer test-token"))
                .withRequestBody(matchingJsonPath("$.externalId", equalTo(contact.id().toString())))
                .withRequestBody(matchingJsonPath("$.email", equalTo("ada@example.com"))));
    }

    @Test
    void un_400_de_salesforce_devient_un_refus_avec_le_message_de_l_apex() {
        salesforce.stubFor(post("/services/apexrest/contact")
                .willReturn(aResponse().withStatus(400)
                        .withHeader("Content-Type", "application/json")
                        .withBody("""
                            {"leadId":null,"status":"email invalide"}
                            """)));

        CrmRejectedException e = assertThrows(CrmRejectedException.class,
                () -> adapter.pushLead(Contact.capture("Ada", "ada@example.com", "Acme")));
        assertEquals("email invalide", e.getMessage());
    }

    @Test
    void un_401_jeton_expire_n_est_pas_un_refus_des_donnees() {
        salesforce.stubFor(post("/services/apexrest/contact").willReturn(aResponse().withStatus(401)));

        assertThrows(CrmUnavailableException.class,
                () -> adapter.pushLead(Contact.capture("Ada", "ada@example.com", "Acme")));
    }

    @Test
    void un_500_de_salesforce_devient_une_indisponibilite() {
        salesforce.stubFor(post("/services/apexrest/contact").willReturn(aResponse().withStatus(500)));

        assertThrows(CrmUnavailableException.class,
                () -> adapter.pushLead(Contact.capture("Ada", "ada@example.com", "Acme")));
    }
}
