package com.eventspark.leadcapture.adapter.out.persistence;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;
import com.eventspark.leadcapture.domain.CrmStatus;
/** Entité JPA : un simple miroir de table, jamais exposée en dehors de ce package. */
@Entity
@Table(name = "contact")
public class ContactEntity {

    @Id
    private UUID id;

    @Column(nullable = false)
    private String firstName;

    @Column(nullable = false)
    private String lastName;

    @Column(nullable = false)
    private String email;

    @Column(nullable = false)
    private String company;

    @Column(nullable = false)
    private Instant capturedAt;

    @Enumerated(EnumType.STRING)          // stocke "SYNCED", pas 1 : robuste si l'ordre de l'enum change
    @Column(nullable = false, length = 16)
    private CrmStatus crmStatus;

    private String crmReference;

    protected ContactEntity() { } // JPA

    public ContactEntity(UUID id, String firstName, String lastName,String email, String company, Instant capturedAt,
                            CrmStatus crmStatus, String crmReference) {
        this.id = id;
        this.firstName = firstName;
        this.lastName = lastName;
        this.email = email;
        this.company = company;
        this.capturedAt = capturedAt;
        this.crmStatus = crmStatus;
        this.crmReference = crmReference;
    }

    public UUID getId() { return id; }
    public String getFirstName() { return firstName; }
    public String getLastName() { return lastName; }
    public String getEmail() { return email; }
    public String getCompany() { return company; }
    public Instant getCapturedAt() { return capturedAt; }
    public CrmStatus getCrmStatus() { return crmStatus; }
    public String getCrmReference() { return crmReference; }
}
