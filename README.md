# Mini Lead Capture — entraînement aligné sur CaptureAnywhere

Petit projet d'entraînement **hors du dépôt CaptureAnywhere**, avec la même
stack (ADR-006), la même architecture hexagonale (ADR-002) et la même
organisation en monorepo.

| Brique | Version (alignée sur le projet) |
|---|---|
| JDK | Eclipse Temurin **25** |
| Spring Boot | **4.1.2** (starters modulaires de Spring Boot 4) |
| Build | Wrapper Maven `mvnw` (pas de Maven installé) |
| Tests hub | JUnit 6, Mockito, Testcontainers 2, WireMock 3.13.2, ArchUnit 1.5.1 |
| Base | PostgreSQL **18** en local (à caler sur la version de votre projet Neon) |
| Front | Angular **22**, Node.js **26 LTS**, Vitest, Playwright |
| Salesforce | Projet SFDX, API **67.0**, Salesforce CLI `sf` |
| CI | GitHub Actions : un job par dossier + check agrégé `ci-status` |

## Structure

```
mini-lead-capture/
├── hub/          Spring Boot hexagonal : domain/, port/, application/, adapter/, config/
├── web/          PWA Angular (à générer : voir docs/web-notes.md)
├── salesforce/   Projet SFDX : Apex REST + test, champ External_Id__c sur Lead
├── docs/         Notes (PWA, file IndexedDB, points d'attention)
└── .github/      Workflow CI
```

## Étape 0 : générer le wrapper Maven (une seule fois)

Le wrapper n'est pas fourni dans l'archive. Deux façons de l'obtenir :

- **Sans Maven installé** : générez un projet vide sur start.spring.io
  (Maven, Java 25, Spring Boot 4.1.2), puis copiez `mvnw`, `mvnw.cmd` et le
  dossier `.mvn/` dans `hub/`.
- **Avec Maven installé** : `cd hub && mvn wrapper:wrapper`.

Puis, sous Linux/macOS : `chmod +x hub/mvnw`. Commitez ces fichiers : la CI
et le Dockerfile utilisent `./mvnw`.

## Architecture hexagonale

```
HTTP ──▶ adapter/in/web (ContactController)
              │ port/in : CaptureContactUseCase
              ▼
         application (ContactService)   ◀── aucune annotation Spring
              │ port/out
      ┌───────┴──────────────┐
      ▼                      ▼
adapter/out/persistence   adapter/out/crm
 (JPA / PostgreSQL)        SalesforceCrmAdapter (profil "salesforce")
                           CsvCrmAdapter (profil par défaut)
```

- `ContactService` n'a aucune annotation Spring ; il est déclaré comme bean
  dans `config/UseCaseConfig`.
- `HexagonalArchitectureTest` (ArchUnit) fait échouer la CI si le cœur
  importe Spring, JPA ou un adaptateur.

## Pyramide de tests (niveaux ISTQB)

| Niveau | Test | Outils |
|---|---|---|
| Composant | `ContactServiceTest` : faux ports écrits à la main, sans Spring | JUnit 6 |
| Composant (web) | `ContactControllerTest` : 201 et 400 | `@WebMvcTest`, `@MockitoBean` |
| Contrat | `SalesforceCrmAdapterContractTest` : requête envoyée et erreur 400 | WireMock |
| Intégration de composants | `JpaContactRepositoryAdapterIntegrationTest` : JPA, Flyway et vrai Postgres | Testcontainers |
| Architecture | `HexagonalArchitectureTest` | ArchUnit |
| Composant (Salesforce) | `ContactLeadServiceTest.cls` : création, idempotence, 400 | Apex `@isTest` |
| Système (E2E) | Scénario hors ligne, à écrire | Playwright |

## Lancer en local

```bash
cd hub && ./mvnw verify          # tous les tests (Docker doit tourner pour Testcontainers)
cd .. && docker compose up --build
# API : POST http://localhost:8080/api/contacts
```

Par défaut, les leads partent dans `leads-export.csv` (adaptateur CSV). Pour
Salesforce :

```bash
cd salesforce
sf org login web -a mini-dev
sf project deploy start -o mini-dev
sf apex run test -o mini-dev --class-names ContactLeadServiceTest --result-format human --code-coverage

# puis lancer le hub avec le profil salesforce :
export SALESFORCE_BASE_URL=https://<votre-domaine>.my.salesforce.com
export SALESFORCE_ACCESS_TOKEN=<jeton>
cd ../hub && ./mvnw spring-boot:run -Dspring-boot.run.profiles=salesforce
```

## Différences avec CaptureAnywhere (volontaires)

- Envoi au CRM **synchrone** : pas d'outbox ni de Cloud Scheduler.
- Jeton Salesforce en variable d'environnement, au lieu d'une External
  Client App en Client Credentials.
- Pas d'authentification (lien magique), pas de déploiement Cloud Run ni
  Neon. Ce sont de bons exercices pour la suite.

## Sources

- Spring Boot 4.1.2 : https://spring.io/blog/2026/10/23/spring-boot-4-1-2-available-now/
- Spring Boot 4, guide de migration (starters) : https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-4.0-Migration-Guide
- Angular, compatibilité des versions : https://angular.dev/reference/versions
- Testcontainers 2 et Spring Boot : https://docs.docker.com/guides/testcontainers-java-jooq-flyway/write-tests/
- WireMock : https://wiremock.org/docs/download-and-installation/
- ArchUnit : https://central.sonatype.com/artifact/com.tngtech.archunit/archunit/1.5.1
- Image Docker postgres 18 (PGDATA) : https://hub.docker.com/_/postgres
- Salesforce CLI : https://developer.salesforce.com/docs/atlas.en-us.sfdx_setup.meta/sfdx_setup/sfdx_setup_install_cli.htm
