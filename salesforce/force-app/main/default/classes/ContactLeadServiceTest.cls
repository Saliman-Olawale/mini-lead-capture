@isTest
private class ContactLeadServiceTest {

    @isTest
    static void creation_dun_lead_depuis_un_contact_valide() {
        RestRequest req = new RestRequest();
        req.requestURI = '/services/apexrest/contact';
        req.httpMethod = 'POST';
        req.requestBody = Blob.valueOf(
                '{"externalId":"ext-1","fullName":"Ada Lovelace","email":"ada@example.com","company":"Analytical Engines"}');
        RestContext.request = req;
        RestContext.response = new RestResponse();

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals('created', response.status);
        List<Lead> leads = [SELECT FirstName, LastName, Email FROM Lead WHERE External_Id__c = 'ext-1'];
        System.assertEquals(1, leads.size());
        System.assertEquals('ada@example.com', leads[0].Email);
    }

    @isTest
    static void meme_external_id_ne_cree_pas_de_doublon() {
        insert new Lead(External_Id__c = 'ext-2', LastName = 'Existant', Company = 'Acme', Email = 'x@example.com');

        RestRequest req = new RestRequest();
        req.requestBody = Blob.valueOf(
                '{"externalId":"ext-2","fullName":"Autre Nom","email":"autre@example.com","company":"Acme"}');
        RestContext.request = req;
        RestContext.response = new RestResponse();

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals('already_exists', response.status);
        System.assertEquals(1, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-2']);
    }

    @isTest
    static void email_manquant_est_rejete_en_400() {
        RestRequest req = new RestRequest();
        req.requestBody = Blob.valueOf('{"externalId":"ext-3","fullName":"Sans Email","company":"Acme"}');
        RestContext.request = req;
        RestContext.response = new RestResponse();

        Test.startTest();
        ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
    }

    @isTest
    static void email_sans_extension_est_rejete_sans_creer_de_lead() {
        RestRequest req = new RestRequest();
        req.requestBody = Blob.valueOf(
                '{"externalId":"ext-4","fullName":"Sample Test","email":"sample@gmail","company":"Acme"}');
        RestContext.request = req;
        RestContext.response = new RestResponse();

        Test.startTest();
        ContactLeadService.LeadResponse response = ContactLeadService.createLead();
        Test.stopTest();

        System.assertEquals(400, RestContext.response.statusCode);
        System.assertEquals('email invalide', response.status);
        System.assertEquals(0, [SELECT COUNT() FROM Lead WHERE External_Id__c = 'ext-4']);
    }
}
