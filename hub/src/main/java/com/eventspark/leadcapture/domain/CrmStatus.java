package com.eventspark.leadcapture.domain;

/** Où en est la synchronisation d'un contact avec le CRM. */
public enum CrmStatus {
    /** Enregistré dans le hub, pas encore confirmé par le CRM (ou CRM indisponible). */
    PENDING,
    /** Présent dans le CRM : un rejeu ne le repousse pas. */
    SYNCED,
    /** Refusé par le CRM (données invalides). */
    REJECTED
}