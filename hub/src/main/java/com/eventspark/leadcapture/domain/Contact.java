package com.eventspark.leadcapture.domain;

import java.time.Instant;
import java.util.Objects;

/**
 * Objet du domaine, sans aucune dépendance à Spring, JPA ou Salesforce.
 * C'est le coeur de l'hexagone : il ne connaît ni la base, ni le web, ni le CRM.
 */
public final class  Contact {

    private final ContactId id;
    private final String fullName;
    private final String email;
    private final String company;
    private final Instant capturedAt;

    public Contact(ContactId id, String fullName, String email, String company, Instant capturedAt) {
        if (fullName == null || fullName.isBlank()) {
            throw new IllegalArgumentException("fullName est obligatoire");
        }
        if (email == null || !email.contains("@")) {
            // Règle métier simple, miroir de D4 dans votre audit : pas de Lead sans email.
            throw new IllegalArgumentException("email est obligatoire et doit être valide");
        }
        this.id = Objects.requireNonNull(id);
        this.fullName = fullName;
        this.email = email;
        this.company = (company == null || company.isBlank()) ? "[Not provided]" : company;
        this.capturedAt = Objects.requireNonNull(capturedAt);
    }

    public static Contact capture(String fullName, String email, String company) {
        return new Contact(ContactId.newId(), fullName, email, company, Instant.now());
    }

    public ContactId id() { return id; }
    public String fullName() { return fullName; }
    public String email() { return email; }
    public String company() { return company; }
    public Instant capturedAt() { return capturedAt; }
}
