package com.customvitae.master;

import jakarta.persistence.*;

import java.time.Instant;

/** The single master CV (single-user app). */
@Entity
@Table(name = "master_profile")
public class MasterProfile {
    @Id
    private Long id = 1L;

    /** Structured master CV as JSON. */
    @Lob
    @Column(name = "cv_json", columnDefinition = "CLOB")
    private String cvJson;

    /** Free-text profile from earlier versions of the app, kept so it can be imported. */
    @Lob
    @Column(name = "content", columnDefinition = "CLOB")
    private String legacyText;

    private Instant updatedAt = Instant.now();

    public Long getId() { return id; }
    public String getCvJson() { return cvJson; }
    public void setCvJson(String cvJson) { this.cvJson = cvJson; this.updatedAt = Instant.now(); }
    public String getLegacyText() { return legacyText; }
    public void setLegacyText(String legacyText) { this.legacyText = legacyText; }
    public Instant getUpdatedAt() { return updatedAt; }
}
