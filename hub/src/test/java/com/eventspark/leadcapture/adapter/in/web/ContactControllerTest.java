package com.eventspark.leadcapture.adapter.in.web;

import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase.CaptureCommand;
import com.eventspark.leadcapture.port.in.FindContactUseCase;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Test de la couche web seule. La logique métier est couverte par ContactServiceTest. */
@WebMvcTest(ContactController.class)
class ContactControllerTest {

    private static final String ADA_JSON = """
            {"firstName":"Ada","lastName":"Lovelace","email":"ada@example.com","company":"Analytical Engines"}
            """;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CaptureContactUseCase captureContact;

    @MockitoBean
    private FindContactUseCase findContact;

    @Test
    void post_contacts_transmet_prenom_et_nom_et_retourne_201() throws Exception {
        Contact fake = Contact.capture("Ada", "Lovelace", "ada@example.com", "Analytical Engines");
        when(captureContact.capture(any())).thenReturn(fake);

        mockMvc.perform(post("/api/contacts").contentType("application/json").content(ADA_JSON))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.firstName").value("Ada"))
                .andExpect(jsonPath("$.lastName").value("Lovelace"))
                .andExpect(jsonPath("$.email").value("ada@example.com"));

        verify(captureContact).capture(
                new CaptureCommand("Ada", "Lovelace", "ada@example.com", "Analytical Engines"));
    }

    @Test
    void post_contacts_invalide_retourne_400_avec_le_message_du_domaine() throws Exception {
        when(captureContact.capture(any())).thenThrow(new IllegalArgumentException("lastName est obligatoire"));

        mockMvc.perform(post("/api/contacts").contentType("application/json")
                        .content("""
                            {"firstName":"Ada","email":"ada@example.com"}
                            """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("lastName est obligatoire"));
    }

    @Test
    void un_refus_du_crm_devient_un_422() throws Exception {
        when(captureContact.capture(any())).thenThrow(new CrmRejectedException("email invalide"));

        mockMvc.perform(post("/api/contacts").contentType("application/json").content(ADA_JSON))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.detail").value("email invalide"));
    }

    @Test
    void un_crm_indisponible_devient_un_503() throws Exception {
        when(captureContact.capture(any()))
                .thenThrow(new CrmUnavailableException("Salesforce indisponible", new RuntimeException()));

        mockMvc.perform(post("/api/contacts").contentType("application/json").content(ADA_JSON))
                .andExpect(status().isServiceUnavailable());
    }

    @Test
    void get_contact_existant_retourne_200() throws Exception {
        Contact contact = Contact.capture("Ada", "Lovelace", "ada@example.com", "Analytical Engines");
        when(findContact.findById(contact.id())).thenReturn(Optional.of(contact));

        mockMvc.perform(get("/api/contacts/{id}", contact.id().value()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(contact.id().toString()))
                .andExpect(jsonPath("$.lastName").value("Lovelace"));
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
}