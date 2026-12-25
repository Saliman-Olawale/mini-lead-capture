package com.eventspark.leadcapture.adapter.in.web;

import com.eventspark.leadcapture.adapter.in.web.ContactController.ContactResponse;
import com.eventspark.leadcapture.domain.Contact;
import com.eventspark.leadcapture.domain.ContactId;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase;
import com.eventspark.leadcapture.port.in.CaptureContactUseCase.CaptureCommand;
import com.eventspark.leadcapture.port.in.FindContactUseCase;
import com.eventspark.leadcapture.port.out.CrmRejectedException;
import com.eventspark.leadcapture.port.out.CrmUnavailableException;

import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Adaptateur d'entrée : traduit HTTP/JSON vers le port d'entrée. Ne contient
 * AUCUNE règle métier ; si vous êtes tenté d'écrire un "if" métier ici,
 * c'est un signe qu'il doit descendre dans ContactService ou Contact.
 */
@RestController
@RequestMapping("/api/contacts")
public class ContactController {

    private final CaptureContactUseCase captureContact;
    private final FindContactUseCase findContact;
    private static final Logger log = LoggerFactory.getLogger(ContactController.class);

    public ContactController(CaptureContactUseCase captureContact, FindContactUseCase findContact) {
        this.captureContact = captureContact;
        this.findContact = findContact;

    }

    @PostMapping
    public ResponseEntity<ContactResponse> create(@RequestBody ContactRequest request) {
        Contact contact = captureContact.capture(request.toCommand());
        return ResponseEntity.status(HttpStatus.CREATED).body(ContactResponse.from(contact));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ContactResponse> findById(@PathVariable UUID id) {
        return findContact.findById(ContactId.of(id))   // Optional<Contact>
                .map(ContactResponse::from)              // Optional<ContactResponse>
                .map(ResponseEntity::ok)                 // Optional<ResponseEntity<ContactResponse>> → 200
                .orElse(ResponseEntity.notFound().build()); // si vide → 404
    }

    /** Une règle métier violée (ex. email manquant) devient un 400 au format RFC 9457. */
    @ExceptionHandler(IllegalArgumentException.class)
    ProblemDetail onInvalidContact(IllegalArgumentException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    /** Le CRM refuse le contact : 422, que le front classe en refus définitif. */
    @ExceptionHandler(CrmRejectedException.class)
    ProblemDetail onCrmRejected(CrmRejectedException e) {
        String detail = switch (e.reason()) {
            case DUPLICATE -> "Un contact existe déjà avec ces informations dans le CRM.";
            case INVALID_DATA -> e.getMessage();   // le détail du CRM (ex. champ trop long)
        };
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatusCode.valueOf(422), detail);
        problem.setProperty("code", e.reason().name());   // stable, lisible par une machine
        return problem;
    }

    /** Le CRM est indisponible : 503, que le front classe en échec passager (il réessaiera). */
        /** Le CRM est indisponible : 503, que le front classe en échec passager (il réessaiera). */
    @ExceptionHandler(CrmUnavailableException.class)
    ProblemDetail onCrmUnavailable(CrmUnavailableException e) {
        log.warn("CRM indisponible : {}", e.getMessage(), e);   // la cause (401, DNS, 500...) dans les logs
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, "CRM momentanément indisponible");
    }

    public record ContactRequest(UUID clientCaptureId, String firstName, String lastName, String email, String company) {
        CaptureCommand toCommand() {
            return new CaptureCommand(clientCaptureId == null ? null : ContactId.of(clientCaptureId),
                    firstName, lastName, email, company);
        }
    }

    public record ContactResponse(String id, String firstName, String lastName, String email, String company, String crmStatus) {
        static ContactResponse from(Contact c) {
            return new ContactResponse(c.id().toString(), c.firstName(), c.lastName(), c.email(), c.company(),c.crmStatus().name());
        }
    }
}
