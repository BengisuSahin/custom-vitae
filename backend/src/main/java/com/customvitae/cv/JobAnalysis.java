package com.customvitae.cv;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

import java.util.List;

/** How a job post's requirements line up with the master CV. Produced by AI when an application starts. */
public record JobAnalysis(
        @JsonPropertyDescription("Company name as written in the job post, or empty string")
        String company,
        @JsonPropertyDescription("Job title as written in the job post, or empty string")
        String role,
        @JsonPropertyDescription("City/country of the job, or empty string")
        String location,
        @JsonPropertyDescription("Remote, Hybrid or On-site if stated, else empty string")
        String workMode,
        @JsonPropertyDescription("Seniority level, e.g. Senior, Lead, Director, or empty string")
        String seniority,
        @JsonPropertyDescription("The job's requirements, must-haves first, 4-10 items, each phrased briefly")
        List<Requirement> requirements,
        @JsonPropertyDescription("8-14 keywords an applicant tracking system would look for")
        List<Keyword> keywords,
        @JsonPropertyDescription("0-100: how well the master CV as written matches this job")
        int masterMatch,
        @JsonPropertyDescription("0-100: lowest realistic match after truthful tailoring")
        int projectedMin,
        @JsonPropertyDescription("0-100: highest realistic match after truthful tailoring")
        int projectedMax
) {
    public enum Importance { MUST, NICE }
    public enum Coverage { STRONG, PARTIAL, GAP }

    public record Requirement(
            @JsonPropertyDescription("Short id like r1, r2")
            String id,
            String text,
            Importance importance,
            @JsonPropertyDescription("STRONG: clearly shown in the CV. PARTIAL: implied or worded differently. GAP: not shown at all")
            Coverage coverage,
            @JsonPropertyDescription("One sentence citing what in the CV supports this, or what is missing")
            String evidence) {}

    public record Keyword(
            String label,
            @JsonPropertyDescription("true if the CV already uses this wording; false if the experience is there but phrased differently or missing")
            boolean inCvWording) {}
}
