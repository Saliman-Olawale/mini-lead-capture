package com.eventspark.leadcapture.adapter.out.crm;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;
import com.github.tomakehurst.wiremock.WireMockServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import com.eventspark.leadcapture.domain.ContactId;   

import java.net.http.HttpClient;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Test de contrat (ISTQB) : on vérifie ce que l'adaptateur ENVOIE à Salesforce
 * et comment il lit la réponse, sans org réelle. WireMock joue l'endpoint Apex REST.
 */
class SalesforceCrmAdapterContractTest {

    private static final Contact ADA = Contact.capture(ContactId.newId(),"Ada", "Lovelace", "ada@example.com", "Analytical Engines");

    private WireMockServer salesforce;
    private SalesforceCrmAdapter adapter;

    @BeforeEach
    void start() {
        salesforce = new WireMockServer(options().dynamicPort());
        salesforce.start();
        // On force HTTP/1.1 : WireMock gère mal le passage automatique en HTTP/2 du client JDK.
        HttpClient http11 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        RestClient.Builder builder = RestClient.builder().requestFactory(new JdkClientHttpRequestFactory(http11));
        adapter = new SalesforceCrmAdapter(builder, salesforce.baseUrl(), "test-token");
    }

    @AfterEach
    void stop() {
        salesforce.stop();
    }

    @Test
    void envoie_external_id_prenom_nom_et_jeton_puis_lit_le_lead_id() {
        salesforce.stubFor(post("/services/apexrest/contact")
                .willReturn(okJson("""
                        {"leadId":"00Q000000000001AAA","status":"created"}
                        """)));

        String leadId = adapter.pushLead(ADA);

        assertEquals("00Q000000000001AAA", leadId);
        salesforce.verify(postRequestedFor(urlEqualTo("/services/apexrest/contact"))
                .withHeader("Authorization", equalTo("Bearer test-token"))
                .withRequestBody(matchingJsonPath("$.externalId", equalTo(ADA.id().toString())))
                .withRequestBody(matchingJsonPath("$.firstName", equalTo("Ada")))
                .withRequestBody(matchingJsonPath("$.lastName", equalTo("Lovelace")))
                .withRequestBody(matchingJsonPath("$.email", equalTo("ada@example.com")))
                .withRequestBody(notContaining("fullName")));
    }

    @Test
    void un_400_de_salesforce_devient_un_refus_avec_le_message_de_l_apex() {
        salesforce.stubFor(post("/services/apexrest/contact")
                .willReturn(aResponse().withStatus(400)
                        .withHeader("Content-Type", "application/json")
                        .withBody("""
                            {"leadId":null,"status":"email invalide"}
                            """)));

        CrmRejectedException e = assertThrows(CrmRejectedException.class, () -> adapter.pushLead(ADA));
        assertEquals("email invalide", e.getMessage());
        assertEquals(CrmRejectedException.Reason.INVALID_DATA, e.reason());
    }

    @Test
    void un_401_jeton_expire_n_est_pas_un_refus_des_donnees() {
        salesforce.stubFor(post("/services/apexrest/contact").willReturn(aResponse().withStatus(401)));

        assertThrows(CrmUnavailableException.class, () -> adapter.pushLead(ADA));
    }

    @Test
    void un_500_de_salesforce_devient_une_indisponibilite() {
        salesforce.stubFor(post("/services/apexrest/contact").willReturn(aResponse().withStatus(500)));

        assertThrows(CrmUnavailableException.class, () -> adapter.pushLead(ADA));
    }

    @Test
    void un_409_de_salesforce_est_un_refus_pour_doublon() {
        salesforce.stubFor(post("/services/apexrest/contact")
                .willReturn(aResponse().withStatus(409)
                        .withHeader("Content-Type", "application/json")
                        .withBody("""
                            {"leadId":null,"status":"DUPLICATES_DETECTED"}
                            """)));

        CrmRejectedException e = assertThrows(CrmRejectedException.class, () -> adapter.pushLead(ADA));
        assertEquals(CrmRejectedException.Reason.DUPLICATE, e.reason());
    }
}