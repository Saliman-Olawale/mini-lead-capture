-- Le nom complet est remplacé par prénom + nom, tous deux obligatoires.
-- Décision : les anciens contacts (données de test) ne sont pas repris.
-- Une colonne NOT NULL sans valeur par défaut ne peut être ajoutée qu'à une table vide.
DELETE FROM contact;

ALTER TABLE contact
    DROP COLUMN full_name,
    ADD COLUMN first_name VARCHAR(255) NOT NULL,
    ADD COLUMN last_name  VARCHAR(255) NOT NULL;