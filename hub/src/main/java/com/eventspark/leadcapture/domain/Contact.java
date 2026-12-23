package com.eventspark.leadcapture.domain;

import java.time.Instant;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * Objet du domaine, sans aucune dépendance à Spring, JPA ou Salesforce.
 * C'est le coeur de l'hexagone : il ne connaît ni la base, ni le web, ni le CRM.
 */
public final class Contact {

    /** Même règle que le front (email.validator.ts) et l'Apex : domaine public avec extension. */
    private static final Pattern EMAIL = Pattern.compile(
            "^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,}$");
    private static final String NOT_PROVIDED = "[Not provided]";

    private final ContactId id;
    private final String firstName;
    private final String lastName;
    private final String email;
    private final String company;
    private final Instant capturedAt;

    public Contact(ContactId id, String firstName, String lastName, String email, String company, Instant capturedAt) {
        this.id = Objects.requireNonNull(id, "id");
        this.firstName = requireText(firstName, "firstName");
        this.lastName = requireText(lastName, "lastName");
        this.email = requireEmail(email);
        this.company = (company == null || company.isBlank()) ? NOT_PROVIDED : company.strip();
        this.capturedAt = Objects.requireNonNull(capturedAt, "capturedAt");
    }

    public static Contact capture(String firstName, String lastName, String email, String company) {
        return new Contact(ContactId.newId(), firstName, lastName, email, company, Instant.now());
    }

    private static String requireText(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " est obligatoire");
        }
        return value.strip();
    }

    private static String requireEmail(String value) {
        String email = value == null ? "" : value.strip();
        if (!EMAIL.matcher(email).matches()) {
            // Règle métier, miroir de D4 dans votre audit : pas de Lead sans email valide.
            throw new IllegalArgumentException("email est obligatoire et doit avoir un domaine valide (ex. nom@societe.com)");
        }
        return email;
    }

    public ContactId id() { return id; }
    public String firstName() { return firstName; }
    public String lastName() { return lastName; }
    public String email() { return email; }
    public String company() { return company; }
    public Instant capturedAt() { return capturedAt; }
}