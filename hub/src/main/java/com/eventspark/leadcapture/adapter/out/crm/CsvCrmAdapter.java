package com.eventspark.leadcapture.adapter.out.crm;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.out.CrmPort;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Adaptateur de repli : écrit dans un CSV plutôt que d'appeler un vrai CRM
 * (l'option "export CSV" du cahier des charges). Actif hors profil "salesforce".
 */
@Component
@Profile("!salesforce")
public class CsvCrmAdapter implements CrmPort {

    private static final String HEADER = "id,first_name,last_name,email,company";
    private static final String EOL = System.lineSeparator();

    private final Path csvFile = Path.of("leads-export.csv");

    /** synchronized : deux requêtes simultanées ne doivent pas entremêler leurs lignes. */
    @Override
    public synchronized String pushLead(Contact contact) {
        String line = Stream.of(contact.id().toString(), contact.firstName(), contact.lastName(),
                        contact.email(), contact.company())
                .map(CsvCrmAdapter::csvField)
                .collect(Collectors.joining(","));
        String content = (Files.notExists(csvFile) ? HEADER + EOL : "") + line + EOL;
        try {
            Files.writeString(csvFile, content, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new UncheckedIOException("Échec d'écriture CSV", e);
        }
        return "csv:" + contact.id();
    }

    /**
     * Champ CSV conforme à la RFC 4180 (guillemets si besoin), protégé contre l'injection
     * de formules : Excel exécute une cellule qui commence par = + - ou @.
     */
    private static String csvField(String value) {
        String safe = value.matches("^[=+\\-@].*") ? "'" + value : value;
        boolean quote = safe.contains(",") || safe.contains("\"") || safe.contains("\n") || safe.contains("\r");
        String escaped = safe.replace("\"", "\"\"");
        return quote ? "\"" + escaped + "\"" : escaped;
    }
}