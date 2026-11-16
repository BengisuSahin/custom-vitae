package com.customvitae.application;

import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;
import com.customvitae.cv.VersionContent;

import java.time.Instant;
import java.util.List;

public final class Dtos {
    private Dtos() {}

    public record AnalyzeRequest(String jobUrl, String jobPostText) {}

    public record TailorRequest(Long baseVersionId, String emphasis) {}

    public record UpdateApplicationRequest(String company, String role, String location, ApplicationStatus status) {}

    public record SaveVersionRequest(VersionContent content, String note) {}

    public record VersionSummary(Long id, int versionNumber, String note, String baseLabel,
                                 Instant createdAt, Instant updatedAt, Instant sentAt,
                                 int score, int pending) {}

    public record VersionDto(Long id, Long applicationId, int versionNumber, String note, String baseLabel,
                             Instant createdAt, Instant updatedAt, Instant sentAt, int score,
                             VersionContent content) {}

    public record ApplicationSummary(Long id, String company, String role, String location,
                                     ApplicationStatus status, Instant createdAt, Instant updatedAt,
                                     boolean analyzed, Integer masterMatch, int versionCount,
                                     VersionSummary latest, String jobUrl) {}

    public record ApplicationDetail(Long id, String company, String role, String location, String workMode,
                                    String seniority, String jobUrl, String jobPostText, ApplicationStatus status,
                                    Instant createdAt, Instant updatedAt, JobAnalysis analysis,
                                    MasterCv masterSnapshot, List<VersionSummary> versions) {}

    public record Overview(List<ApplicationSummary> applications, Instant masterUpdatedAt,
                           int sentBeforeMasterChange) {}
}
