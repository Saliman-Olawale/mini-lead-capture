@RestResource(urlMapping='/contact/*')
global with sharing class ContactLeadService {

    /** Même règle que le front et le hub : domaine public avec extension. */
    private static final Pattern EMAIL = Pattern.compile(
            '^[A-Za-z0-9.!#$%&\'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,}$');

    /** Erreurs Salesforce qui signifient « données invalides » (à distinguer d'un problème de droits). */
    private static final Set<StatusCode> DATA_ERRORS = new Set<StatusCode>{
            StatusCode.INVALID_EMAIL_ADDRESS,
            StatusCode.REQUIRED_FIELD_MISSING,
            StatusCode.STRING_TOO_LONG,
            StatusCode.FIELD_CUSTOM_VALIDATION_EXCEPTION
    };

    @HttpPost
    global static LeadResponse createLead() {
        LeadRequest body = (LeadRequest) JSON.deserialize(
                RestContext.request.requestBody.toString(), LeadRequest.class);

        if (String.isBlank(body.firstName) || String.isBlank(body.lastName)) {
            return badRequest('prénom et nom sont obligatoires');
        }
        if (String.isBlank(body.email) || !EMAIL.matcher(body.email).matches()) {
            return badRequest('email invalide');
        }

        List<Lead> existing = [
                SELECT Id FROM Lead
                WHERE External_Id__c = :body.externalId
                WITH USER_MODE
                LIMIT 1
        ];
        if (!existing.isEmpty()) {
            return new LeadResponse(existing[0].Id, 'already_exists');
        }

        Lead newLead = new Lead(
                External_Id__c = body.externalId,
                FirstName = body.firstName.trim(),
                LastName = body.lastName.trim(),
                Email = body.email,
                Company = String.isBlank(body.company) ? '[Not provided]' : body.company
        );

        try {
            insert as user newLead;
        } catch (DmlException e) {
            StatusCode code = e.getDmlType(0);
            if (code == StatusCode.DUPLICATES_DETECTED) {
                RestContext.response.statusCode = 409;   // Conflict : un Lead équivalent existe déjà
                return new LeadResponse(null, 'DUPLICATES_DETECTED');
            }
            if (DATA_ERRORS.contains(code)) {
                return badRequest(e.getDmlMessage(0));   // données invalides : 400
            }
            throw e; // droits, verrouillage... : vraie erreur serveur, le hub réessaiera
        }
        return new LeadResponse(newLead.Id, 'created');
    }

    private static LeadResponse badRequest(String message) {
        RestContext.response.statusCode = 400;
        return new LeadResponse(null, message);
    }

    global class LeadRequest {
        public String externalId;
        public String firstName;
        public String lastName;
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