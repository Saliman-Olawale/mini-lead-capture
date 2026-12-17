package com.eventspark.leadcapture.adapter.out.crm;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmPort;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

/**
 * Adaptateur de repli : écrit dans un CSV plutôt que d'appeler un vrai CRM.
 * Utile en local/CI quand on n'a pas (ou pas encore) d'org Salesforce
 * disponible, exactement comme l'option "export CSV" du cahier des charges.
 */
@Component
@Profile("!salesforce")
public class CsvCrmAdapter implements CrmPort {

    private final Path csvFile = Path.of("leads-export.csv");

    @Override
    public String pushLead(Contact contact) {
        String line = String.join(",", contact.id().toString(), contact.fullName(), contact.email(), contact.company());
        try {
            Files.writeString(csvFile, line + System.lineSeparator(),
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new RuntimeException("Échec d'écriture CSV", e);
        }
        return "csv:" + contact.id();
    }
}
