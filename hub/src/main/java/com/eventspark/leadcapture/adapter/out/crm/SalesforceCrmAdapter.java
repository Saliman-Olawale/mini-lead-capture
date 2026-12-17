package com.eventspark.leadcapture.adapter.out.crm;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Adaptateur de sortie vers Salesforce : appelle l'endpoint Apex REST
 * exposé par la classe ContactLeadService (voir salesforce/force-app).
 * Actif uniquement sur le profil "salesforce".
 *
 * Dans CaptureAnywhere, le jeton vient d'une External Client App en flux
 * Client Credentials ; ici, un jeton en variable d'environnement suffit
 * pour s'entraîner.
 */
@Component
@Profile("salesforce")
public class SalesforceCrmAdapter implements CrmPort {

    private final RestClient restClient;

    public SalesforceCrmAdapter(RestClient.Builder builder,
                                @Value("${salesforce.base-url}") String baseUrl,
                                @Value("${salesforce.access-token}") String accessToken) {
        this.restClient = builder
                .baseUrl(baseUrl)
                .defaultHeader("Authorization", "Bearer " + accessToken)
                .build();
    }

    @Override
    public String pushLead(Contact contact) {
        SalesforceLeadResponse response = restClient.post()
                .uri("/services/apexrest/contact")
                .body(new SalesforceLeadRequest(
                        contact.id().toString(), contact.fullName(), contact.email(), contact.company()))
                .retrieve()
                .body(SalesforceLeadResponse.class);
        return response != null ? response.leadId() : null;
    }

    record SalesforceLeadRequest(String externalId, String fullName, String email, String company) {}
    record SalesforceLeadResponse(String leadId, String status) {}
}
