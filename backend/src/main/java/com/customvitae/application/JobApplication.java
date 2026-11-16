package com.customvitae.application;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** One job you apply to: the job post, its analysis, a snapshot of your master CV, and every CV version. */
@Entity
@Table(name = "job_application")
public class JobApplication {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String company;
    private String role;
    private String location;
    private String workMode;
    private String seniority;
    @Column(length = 2000)
    private String jobUrl;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String jobPostText;

    @Enumerated(EnumType.STRING)
    private ApplicationStatus status = ApplicationStatus.DRAFT;

    /** JobAnalysis as JSON. Null for applications created before analysis existed. */
    @Lob
    @Column(columnDefinition = "CLOB")
    private String analysisJson;

    /** The master CV as it was when this application started. */
    @Lob
    @Column(columnDefinition = "CLOB")
    private String masterSnapshotJson;

    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();

    @OneToMany(mappedBy = "application", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("versionNumber DESC")
    private List<CvVersion> versions = new ArrayList<>();

    public Long getId() { return id; }
    public String getCompany() { return company; }
    public void setCompany(String v) { company = v; touch(); }
    public String getRole() { return role; }
    public void setRole(String v) { role = v; touch(); }
    public String getLocation() { return location; }
    public void setLocation(String v) { location = v; touch(); }
    public String getWorkMode() { return workMode; }
    public void setWorkMode(String v) { workMode = v; touch(); }
    public String getSeniority() { return seniority; }
    public void setSeniority(String v) { seniority = v; touch(); }
    public String getJobUrl() { return jobUrl; }
    public void setJobUrl(String v) { jobUrl = v; touch(); }
    public String getJobPostText() { return jobPostText; }
    public void setJobPostText(String v) { jobPostText = v; touch(); }
    public ApplicationStatus getStatus() { return status; }
    public void setStatus(ApplicationStatus v) { status = v; touch(); }
    public String getAnalysisJson() { return analysisJson; }
    public void setAnalysisJson(String v) { analysisJson = v; touch(); }
    public String getMasterSnapshotJson() { return masterSnapshotJson; }
    public void setMasterSnapshotJson(String v) { masterSnapshotJson = v; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public List<CvVersion> getVersions() { return versions; }

    public void touch() { updatedAt = Instant.now(); }

    public int nextVersionNumber() {
        return versions.stream().mapToInt(CvVersion::getVersionNumber).max().orElse(0) + 1;
    }
}
