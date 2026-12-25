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
    /** Longueurs maximales communes à nos CRM (les plus strictes : champs standard du Lead Salesforce). */
    static final int FIRST_NAME_MAX = 40;
    static final int LAST_NAME_MAX = 80;
    static final int EMAIL_MAX = 80;
    static final int COMPANY_MAX = 255;
    private final ContactId id;
    private final String firstName;
    private final String lastName;
    private final String email;
    private final String company;
    private final Instant capturedAt;
    private final CrmStatus crmStatus;
    /** Référence côté CRM (Id du Lead Salesforce, ou "csv:..."), connue une fois synchronisé. */
    private final String crmReference;

    public Contact(ContactId id, String firstName, String lastName, String email, String company,
                     Instant capturedAt, CrmStatus crmStatus, String crmReference) {
        this.id = Objects.requireNonNull(id, "id");
        this.firstName = requireText(firstName, "firstName", FIRST_NAME_MAX);
        this.lastName = requireText(lastName, "lastName", LAST_NAME_MAX);
        this.email = requireEmail(email);
        this.company = (company == null || company.isBlank()) ? NOT_PROVIDED : maxLength(company.strip(), "company", COMPANY_MAX);
        this.capturedAt = Objects.requireNonNull(capturedAt, "capturedAt");
        this.crmStatus = Objects.requireNonNull(crmStatus, "crmStatus");
        this.crmReference = crmReference;
    }

        /** Nouvelle capture : l'identifiant vient de l'appareil (clé d'idempotence), statut PENDING. */
    public static Contact capture(ContactId id,String firstName, String lastName, String email, String company) {
        return new Contact(id, firstName, lastName, email, company, Instant.now(), CrmStatus.PENDING, null);
    }

        /** Le contact est dans le CRM. Renvoie une NOUVELLE instance : Contact reste immuable. */
    public Contact markSynced(String crmReference) {
        return new Contact(id, firstName, lastName, email, company, capturedAt, CrmStatus.SYNCED, crmReference);
    }

    public Contact markRejected() {
        return new Contact(id, firstName, lastName, email, company, capturedAt, CrmStatus.REJECTED, null);
    }

    private static String requireText(String value, String field, int max) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " est obligatoire");
        }
        return maxLength(value.strip(), field, max);
    }

    private static String maxLength(String value, String field, int max) {
        if (value.length() > max) {
            throw new IllegalArgumentException(field + " ne doit pas dépasser " + max + " caractères");
        }
        return value;
    }

    private static String requireEmail(String value) {
        String email = value == null ? "" : value.strip();
        if (!EMAIL.matcher(email).matches()) {
            // Règle métier, miroir de D4 dans votre audit : pas de Lead sans email valide.
            throw new IllegalArgumentException("email est obligatoire et doit avoir un domaine valide (ex. nom@societe.com)");
        }
        maxLength(email, "email", EMAIL_MAX);
        return email;
    }

    public ContactId id() { return id; }
    public String firstName() { return firstName; }
    public String lastName() { return lastName; }
    public String email() { return email; }
    public String company() { return company; }
    public Instant capturedAt() { return capturedAt; }
    public CrmStatus crmStatus() { return crmStatus; }
    public String crmReference() { return crmReference; }
    public boolean isSynced() { return crmStatus == CrmStatus.SYNCED; }
}