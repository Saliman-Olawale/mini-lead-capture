CREATE TABLE contact (
    id          UUID PRIMARY KEY,
    full_name   VARCHAR(255) NOT NULL,
    email       VARCHAR(255) NOT NULL,
    company     VARCHAR(255) NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL
);

-- PostgreSQL n'indexe pas automatiquement les colonnes hors clé primaire (cf. O5 de votre audit) :
CREATE INDEX idx_contact_email ON contact (email);
