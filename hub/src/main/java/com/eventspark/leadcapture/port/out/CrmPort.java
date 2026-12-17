package com.eventspark.leadcapture.port.out;

import com.eventspark.leadcapture.domain.Contact;

/**
 * Port de sortie vers "un CRM quelconque". Exactement le rôle de votre
 * CrmAdapter côté CaptureAnywhere (Salesforce / HubSpot / CSV) : l'application
 * ne connaît que ce contrat, jamais l'API réelle du CRM.
 */
public interface CrmPort {

    /** @return l'identifiant externe attribué par le CRM (ex : Salesforce Lead Id). */
    String pushLead(Contact contact);
}
