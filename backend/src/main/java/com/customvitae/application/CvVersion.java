package com.customvitae.application;

import jakarta.persistence.*;

import java.time.Instant;

/** One CV version. Drafts are editable; once sent, a version is locked for good. */
@Entity
@Table(name = "cv_version")
public class CvVersion {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private JobApplication application;

    private int versionNumber;

    @Column(length = 1000)
    private String note;

    /** What this version was built from, e.g. "Master CV" or "Northwind Pay v4". */
    private String baseLabel;

    /** VersionContent as JSON. */
    @Lob
    @Column(columnDefinition = "CLOB")
    private String contentJson;

    private Instant createdAt = Instant.now();
    private Instant updatedAt;
    private Instant sentAt;

    protected CvVersion() {}

    public CvVersion(JobApplication application, int versionNumber, String note, String baseLabel, String contentJson) {
        this.application = application;
        this.versionNumber = versionNumber;
        this.note = note;
        this.baseLabel = baseLabel;
        this.contentJson = contentJson;
        this.updatedAt = createdAt;
    }

    public Long getId() { return id; }
    public JobApplication getApplication() { return application; }
    public int getVersionNumber() { return versionNumber; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getBaseLabel() { return baseLabel; }
    public String getContentJson() { return contentJson; }
    public void setContentJson(String json) { this.contentJson = json; this.updatedAt = Instant.now(); }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt == null ? createdAt : updatedAt; }
    public Instant getSentAt() { return sentAt; }
    public void markSent() { this.sentAt = Instant.now(); }
    public boolean isLocked() { return sentAt != null; }
}
