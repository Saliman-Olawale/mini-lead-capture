/**
 * Point d'entrée Apex REST appelé par le SalesforceCrmAdapter côté Spring Boot.
 * Miroir simplifié de votre vrai adaptateur Salesforce (ADR-002/009) :
 * on reçoit un contact externe et on crée (ou retrouve) un Lead.
 */
@RestResource(urlMapping='/contact/*')
global with sharing class ContactLeadService {

    @HttpPost
    global static LeadResponse createLead() {
        RestRequest req = RestContext.request;
        LeadRequest body = (LeadRequest) JSON.deserialize(
                req.requestBody.toString(), LeadRequest.class);

        if (String.isBlank(body.email)) {
            // Miroir de la décision D4 de votre audit : pas de Lead sans email.
            RestContext.response.statusCode = 400;
            return new LeadResponse(null, 'email est obligatoire');
        }

        // Idempotence par External Id, comme vos captures hors ligne (UUID client).
        // Une liste, jamais une assignation directe : une requête sans résultat
        // sur un sObject unique lève une exception en Apex.
        List<Lead> existing = [
                SELECT Id FROM Lead
                WHERE External_Id__c = :body.externalId
                LIMIT 1
        ];

        if (!existing.isEmpty()) {
            return new LeadResponse(existing[0].Id, 'already_exists');
        }

        List<String> parts = body.fullName.split(' ', 2);
        Lead newLead = new Lead(
                External_Id__c = body.externalId,
                FirstName = parts.size() > 1 ? parts[0] : null,
                LastName = parts.size() > 1 ? parts[1] : body.fullName,
                Email = body.email,
                Company = String.isBlank(body.company) ? '[Not provided]' : body.company
        );
        insert newLead;

        return new LeadResponse(newLead.Id, 'created');
    }

    global class LeadRequest {
        public String externalId;
        public String fullName;
        public String email;
        public String company;
    }

    global class LeadResponse {
        public String leadId;
        public String status;
        public LeadResponse(String leadId, String status) {
            this.leadId = leadId;
            this.status = status;
        }
    }
}
