@isTest
private class ContactLeadServiceTest {

    /** Prépare la requête REST simulée : chaque test ne fournit que le corps JSON. */
    private static void givenRequest(String json) {
        RestRequest req = new RestRequest();
        req.requestURI = '/services/apexrest/contact';
        req.httpMethod = 'POST';
        req.requestBody = Blob.valueOf(json);
        RestContext.request = req;
        RestContext.response = new RestResponse();
    }

    @isTest
    static void creation_dun_lead_avec_prenom_et_nom() {
        givenRequest('{"externalId":"ext-1","firstName":"Ada","lastName":"Lovelace",'
                + '"email":"ada@example.com","company":"Analytical Engines"}');

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals('created', response.status);
        List<Lead> leads = [SELECT FirstName, LastName, Email FROM Lead WHERE External_Id__c = 'ext-1'];
        System.assertEquals(1, leads.size());
        System.assertEquals('Ada', leads[0].FirstName);
        System.assertEquals('Lovelace', leads[0].LastName);
        System.assertEquals('ada@example.com', leads[0].Email);
    }

    @isTest
    static void meme_external_id_ne_cree_pas_de_doublon() {
        insert new Lead(External_Id__c = 'ext-2', LastName = 'Existant', Company = 'Acme', Email = 'x@example.com');
        givenRequest('{"externalId":"ext-2","firstName":"Autre","lastName":"Nom",'
                + '"email":"autre@example.com","company":"Acme"}');

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals('already_exists', response.status);
        System.assertEquals(1, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-2']);
    }

    @isTest
    static void prenom_manquant_est_rejete_en_400() {
        givenRequest('{"externalId":"ext-3","lastName":"Lovelace","email":"ada@example.com"}');

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
        System.assertEquals('prénom et nom sont obligatoires', response.status);
        System.assertEquals(0, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-3']);
    }

    @isTest
    static void nom_manquant_est_rejete_en_400() {
        givenRequest('{"externalId":"ext-4","firstName":"Ada","email":"ada@example.com"}');

        Test.startTest();
        ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
        System.assertEquals(0, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-4']);
    }

    @isTest
    static void email_manquant_est_rejete_en_400() {
        givenRequest('{"externalId":"ext-5","firstName":"Sans","lastName":"Email","company":"Acme"}');

        Test.startTest();
        ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
    }

    @isTest
    static void email_sans_extension_est_rejete_sans_creer_de_lead() {
        givenRequest('{"externalId":"ext-6","firstName":"Sample","lastName":"Test",'
                + '"email":"sample@gmail","company":"Acme"}');

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
        System.assertEquals('email invalide', response.status);
        System.assertEquals(0, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-6']);
    }
}