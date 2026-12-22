package com.eventspark.leadcapture.adapter.in.web;

import com.eventspark.leadcapture.port.in.FindContactUseCase;
import com.eventspark.leadcapture.port.out.CrmRejectedException;

import java.util.Optional;
import java.util.UUID;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Test de la couche web seule (Spring Boot 4 : @WebMvcTest a changé de
 * package, et @MockBean est remplacé par @MockitoBean).
 * La logique métier est couverte par ContactServiceTest.
 */
@WebMvcTest(ContactController.class)
class ContactControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CaptureContactUseCase captureContact;

    @MockitoBean
    private FindContactUseCase findContact;

    @Test
    void post_contacts_retourne_201_avec_le_contact_cree() throws Exception {
        Contact fake = Contact.capture("Ada Lovelace", "ada@example.com", "Analytical Engines");
        when(captureContact.capture(any())).thenReturn(fake);

        mockMvc.perform(post("/api/contacts")
                        .contentType("application/json")
                        .content("""
                            {"fullName":"Ada Lovelace","email":"ada@example.com","company":"Analytical Engines"}
                            """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value("ada@example.com"));
    }

    @Test
    void post_contacts_sans_email_retourne_400() throws Exception {
        when(captureContact.capture(any())).thenThrow(new IllegalArgumentException("email est obligatoire"));

        mockMvc.perform(post("/api/contacts")
                        .contentType("application/json")
                        .content("""
                            {"fullName":"Sans Email","company":"Acme"}
                            """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("email est obligatoire"));
    }

    @Test
    void get_contact_existant_retourne_200() throws Exception {
        Contact contact = Contact.capture("Ada Lovelace", "ada@example.com", "Analytical Engines");
        when(findContact.findById(contact.id())).thenReturn(Optional.of(contact));

        mockMvc.perform(get("/api/contacts/{id}", contact.id().value()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(contact.id().toString()))
                .andExpect(jsonPath("$.email").value("ada@example.com"));
    }

    @Test
    void get_contact_inconnu_retourne_404() throws Exception {
        when(findContact.findById(any())).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/contacts/{id}", UUID.randomUUID()))
                .andExpect(status().isNotFound());
    }

    @Test
    void get_avec_id_mal_forme_retourne_400_sans_appeler_le_use_case() throws Exception {
        mockMvc.perform(get("/api/contacts/pas-un-uuid"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(findContact);
    }

    @Test
void un_refus_du_crm_devient_un_422() throws Exception {
    when(captureContact.capture(any())).thenThrow(new CrmRejectedException("email invalide"));

    mockMvc.perform(post("/api/contacts")
                    .contentType("application/json")
                    .content("""
                        {"fullName":"Ada Lovelace","email":"ada@example.com"}
                        """))
            .andExpect(status().isUnprocessableContent())
            .andExpect(jsonPath("$.detail").value("email invalide"));
}
}
