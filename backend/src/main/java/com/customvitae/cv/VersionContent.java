package com.customvitae.cv;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * One CV version as a set of suggestions on top of a base CV.
 * Every summary/bullet is an {@link Item}: the base text, the AI's suggested text, and the user's decision.
 * The final CV is what you get after applying the accepted suggestions.
 */
public record VersionContent(
        MasterCv.Header header,
        Item summary,
        List<RoleBlock> experience,
        List<MasterCv.SkillGroup> skills,
        boolean skillsReordered,
        List<MasterCv.Education> education,
        List<MasterCv.Project> projects,
        List<String> certifications,
        List<String> languages,
        List<String> hiddenSections,
        int baseScore
) {
    public enum Kind { UNCHANGED, REPHRASE, CONFIRM, MANUAL }
    public enum Decision { PENDING, ACCEPTED, REJECTED }

    public record Item(String id, String original, String suggested, Kind kind, String reason,
                       int scoreGain, List<String> requirementIds, Decision decision) {

        /** The text that appears on the CV, or null if the item is dropped. */
        public String finalText() {
            String orig = original == null ? "" : original;
            String sugg = suggested == null ? "" : suggested;
            boolean useSuggestion = kind == Kind.UNCHANGED || kind == Kind.MANUAL || decision == Decision.ACCEPTED;
            String text = useSuggestion ? (sugg.isBlank() ? orig : sugg) : orig;
            return text.isBlank() ? null : text;
        }

        @JsonIgnore
        public boolean isSuggestion() { return kind == Kind.REPHRASE || kind == Kind.CONFIRM; }

        @JsonIgnore
        public boolean isPending() { return isSuggestion() && (decision == null || decision == Decision.PENDING); }

        @JsonIgnore
        public boolean isAccepted() {
            return kind == Kind.MANUAL || (isSuggestion() && decision == Decision.ACCEPTED);
        }

        public Item withId(String newId) {
            return new Item(newId, original, suggested, kind, reason, scoreGain, requirementIds,
                    isSuggestion() && decision == null ? Decision.PENDING : decision);
        }

        public static Item unchanged(String text) {
            return new Item(null, text, text, Kind.UNCHANGED, "", 0, List.of(), null);
        }
    }

    public record RoleBlock(String title, String company, String location, String startDate, String endDate,
                            List<Item> bullets) {}

    /** All items: summary first, then bullets in order. */
    @JsonIgnore
    public List<Item> items() {
        List<Item> all = new ArrayList<>();
        if (summary != null) all.add(summary);
        if (experience != null) experience.forEach(r -> { if (r.bullets() != null) all.addAll(r.bullets()); });
        return all;
    }

    /** Estimated match: base score plus the gain of every accepted suggestion, capped at 100. */
    public int score() {
        int gained = items().stream().filter(Item::isAccepted).mapToInt(Item::scoreGain).sum();
        return Math.max(0, Math.min(100, baseScore + gained));
    }

    public int pendingCount() {
        return (int) items().stream().filter(Item::isPending).count();
    }

    /** Gives every item a stable id (s, r0b0, r0b1, ...) and defaults decisions to PENDING. */
    public VersionContent withIds() {
        Item s = summary == null ? null : summary.withId("s");
        List<RoleBlock> roles = new ArrayList<>();
        List<RoleBlock> exp = experience == null ? List.of() : experience;
        for (int i = 0; i < exp.size(); i++) {
            RoleBlock r = exp.get(i);
            List<Item> bullets = new ArrayList<>();
            List<Item> src = r.bullets() == null ? List.of() : r.bullets();
            for (int j = 0; j < src.size(); j++) bullets.add(src.get(j).withId("r" + i + "b" + j));
            roles.add(new RoleBlock(r.title(), r.company(), r.location(), r.startDate(), r.endDate(), bullets));
        }
        return new VersionContent(header, s, roles, skills, skillsReordered, education, projects,
                certifications, languages, hiddenSections == null ? List.of() : hiddenSections, baseScore);
    }

    /** The CV as it would be sent: accepted suggestions applied, hidden sections removed. */
    public MasterCv toFinalCv() {
        List<String> hidden = hiddenSections == null ? List.of() : hiddenSections;
        String sum = hidden.contains("summary") || summary == null ? "" : Objects.requireNonNullElse(summary.finalText(), "");
        List<MasterCv.Role> roles = hidden.contains("experience") || experience == null ? List.of()
                : experience.stream().map(r -> new MasterCv.Role(r.title(), r.company(), r.location(),
                        r.startDate(), r.endDate(),
                        (r.bullets() == null ? List.<Item>of() : r.bullets()).stream()
                                .map(Item::finalText).filter(Objects::nonNull).toList())).toList();
        return new MasterCv(header, sum, roles,
                hidden.contains("skills") ? List.of() : skills,
                hidden.contains("education") ? List.of() : education,
                hidden.contains("projects") ? List.of() : projects,
                hidden.contains("certifications") ? List.of() : certifications,
                hidden.contains("languages") ? List.of() : languages).normalized();
    }

    /** A version with no suggestions: the base CV as-is. Used for legacy data. */
    public static VersionContent fromPlainCv(MasterCv cv, int baseScore) {
        MasterCv n = cv.normalized();
        List<RoleBlock> roles = n.experience().stream().map(r -> new RoleBlock(r.title(), r.company(), r.location(),
                r.startDate(), r.endDate(), r.bullets().stream().map(Item::unchanged).toList())).toList();
        return new VersionContent(n.header(), Item.unchanged(n.summary()), roles, n.skills(), false,
                n.education(), n.projects(), n.certifications(), n.languages(), List.of(), baseScore).withIds();
    }
}
