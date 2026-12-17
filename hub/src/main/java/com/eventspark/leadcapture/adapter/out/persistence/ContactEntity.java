package com.eventspark.leadcapture.adapter.out.persistence;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** Entité JPA : un simple miroir de table, jamais exposée en dehors de ce package. */
@Entity
@Table(name = "contact")
public class ContactEntity {

    @Id
    private UUID id;

    @Column(nullable = false)
    private String fullName;

    @Column(nullable = false)
    private String email;

    @Column(nullable = false)
    private String company;

    @Column(nullable = false)
    private Instant capturedAt;

    protected ContactEntity() { } // JPA

    public ContactEntity(UUID id, String fullName, String email, String company, Instant capturedAt) {
        this.id = id;
        this.fullName = fullName;
        this.email = email;
        this.company = company;
        this.capturedAt = capturedAt;
    }

    public UUID getId() { return id; }
    public String getFullName() { return fullName; }
    public String getEmail() { return email; }
    public String getCompany() { return company; }
    public Instant getCapturedAt() { return capturedAt; }
}
