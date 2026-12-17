package com.eventspark.leadcapture.domain;

import java.util.Objects;
import java.util.UUID;

/** Identifiant du domaine, utilisé aussi comme External Id côté CRM (idempotence). */
public final class ContactId {

    private final UUID value;

    private ContactId(UUID value) {
        this.value = Objects.requireNonNull(value);
    }

    public static ContactId newId() {
        return new ContactId(UUID.randomUUID());
    }

    public static ContactId of(UUID value) {
        return new ContactId(value);
    }

    public static ContactId of(String value) {
        return new ContactId(UUID.fromString(value));
    }

    public UUID value() { return value; }

    @Override
    public boolean equals(Object o) {
        return o instanceof ContactId other && other.value.equals(value);
    }

    @Override
    public int hashCode() { return value.hashCode(); }

    @Override
    public String toString() { return value.toString(); }
}
