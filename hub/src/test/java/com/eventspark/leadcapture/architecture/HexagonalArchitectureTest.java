package com.eventspark.leadcapture.architecture;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/**
 * Garde-fou de l'architecture hexagonale (même règle qu'ADR-002 de
 * CaptureAnywhere : le domaine ne dépend d'aucun CRM ni framework).
 * Si quelqu'un importe JPA ou un adaptateur dans le cœur, la CI échoue.
 */
class HexagonalArchitectureTest {

    private static final String ROOT = "com.eventspark.leadcapture";
    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(ROOT);
    }

    @Test
    void le_coeur_ne_depend_ni_de_spring_ni_de_jpa() {
        noClasses().that().resideInAnyPackage(ROOT + ".domain..", ROOT + ".port..", ROOT + ".application..")
                .should().dependOnClassesThat().resideInAnyPackage("org.springframework..", "jakarta.persistence..")
                .check(classes);
    }

    @Test
    void le_coeur_ne_depend_d_aucun_adaptateur() {
        noClasses().that().resideInAnyPackage(ROOT + ".domain..", ROOT + ".port..", ROOT + ".application..")
                .should().dependOnClassesThat().resideInAPackage(ROOT + ".adapter..")
                .check(classes);
    }

    @Test
    void les_adaptateurs_ne_se_connaissent_pas_entre_eux() {
        noClasses().that().resideInAPackage(ROOT + ".adapter.in..")
                .should().dependOnClassesThat().resideInAPackage(ROOT + ".adapter.out..")
                .check(classes);
    }
}
