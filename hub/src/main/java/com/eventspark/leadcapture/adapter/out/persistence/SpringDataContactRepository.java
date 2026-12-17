package com.eventspark.leadcapture.adapter.out.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

/** Interface technique Spring Data, invisible du domaine. */
public interface SpringDataContactRepository extends JpaRepository<ContactEntity, UUID> {
}
