package com.eventspark.leadcapture.config;

import com.eventspark.leadcapture.application.ContactService;
import com.eventspark.leadcapture.port.out.ContactRepositoryPort;
import com.eventspark.leadcapture.port.out.CrmPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Câblage des use cases : seul endroit où Spring "voit" l'application.
 * Spring injecte les adaptateurs actifs (JPA, CSV ou Salesforce selon le profil).
 */
@Configuration
public class UseCaseConfig {

    @Bean
    ContactService  contactService(ContactRepositoryPort repository, CrmPort crm) {
        return new ContactService(repository, crm);
    }

}
