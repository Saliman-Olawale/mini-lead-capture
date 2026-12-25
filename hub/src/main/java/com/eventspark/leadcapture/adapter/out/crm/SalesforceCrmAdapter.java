package com.eventspark.leadcapture.adapter.out.crm;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmPort;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;
import com.eventspark.leadcapture.port.out.CrmRejectedException.Reason;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatusCode;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Adaptateur de sortie vers Salesforce : appelle l'endpoint Apex REST ContactLeadService.
 * Actif uniquement sur le profil "salesforce".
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
        try {
            SalesforceLeadResponse response = restClient.post()
                    .uri("/services/apexrest/contact")
                    .body(SalesforceLeadRequest.from(contact))
                    .retrieve()
                    .body(SalesforceLeadResponse.class);
            return response != null ? response.leadId() : null;
        } catch (HttpClientErrorException e) {
            // 4xx : refus des DONNÉES (400, 422) ou problème de configuration (401, 403, 404, 429...)
                        int status = e.getStatusCode().value();
            if (status == 409) {
                throw new CrmRejectedException(Reason.DUPLICATE, rejectionMessage(e));
            }
            if (status == 400 || status == 422) {
                throw new CrmRejectedException(Reason.INVALID_DATA, rejectionMessage(e));
            }

            throw new CrmUnavailableException("Salesforce refuse l'appel (statut " + e.getStatusCode().value() + ")", e);
        } catch (RestClientException e) {
            // 5xx, réseau coupé, délai dépassé
            throw new CrmUnavailableException("Salesforce indisponible", e);
        }
    }

    /** Reprend le message de l'Apex (champ "status") s'il est lisible, sinon un message générique. */
    private static String rejectionMessage(HttpClientErrorException e) {
        try {
            SalesforceLeadResponse body = e.getResponseBodyAs(SalesforceLeadResponse.class);
            if (body != null && body.status() != null && !body.status().isBlank()) {
                return body.status();
            }
        } catch (RuntimeException ignored) {
            // corps illisible : on garde le message générique
        }
        return "Contact refusé par Salesforce";
    }

    /** Contrat de l'endpoint Apex (classe LeadRequest côté Salesforce). */
    record SalesforceLeadRequest(String externalId, String firstName, String lastName, String email, String company) {
        static SalesforceLeadRequest from(Contact c) {
            return new SalesforceLeadRequest(c.id().toString(), c.firstName(), c.lastName(), c.email(), c.company());
        }
    }

    record SalesforceLeadResponse(String leadId, String status) {}
}