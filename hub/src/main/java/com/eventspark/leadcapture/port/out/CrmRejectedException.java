package com.eventspark.leadcapture.port.out;

public class CrmRejectedException extends RuntimeException {

    /** Raisons métier d'un refus, communes à tous les CRM. Chaque adaptateur y traduit les codes de son CRM. */
    public enum Reason { DUPLICATE, INVALID_DATA }
    private final Reason reason;

    public CrmRejectedException(Reason reason, String message) {
        super(message);
        this.reason = reason;
    }

    public Reason reason() { return reason; }
}
