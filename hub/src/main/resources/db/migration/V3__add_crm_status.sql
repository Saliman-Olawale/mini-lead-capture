-- Suivi de la synchronisation CRM : rend la capture idempotente et trace les refus.
ALTER TABLE contact
    ADD COLUMN crm_status    VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN crm_reference VARCHAR(64),
    ADD CONSTRAINT ck_contact_crm_status CHECK (crm_status IN ('PENDING', 'SYNCED', 'REJECTED'));