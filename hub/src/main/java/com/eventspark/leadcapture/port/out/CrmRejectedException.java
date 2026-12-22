package com.eventspark.leadcapture.port.out;

public class CrmRejectedException extends RuntimeException {
    public CrmRejectedException(String message) {
        super(message);
    }
}
