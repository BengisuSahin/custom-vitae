package com.customvitae.ai;

import com.customvitae.cv.MasterCv;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;

import java.util.List;

/** What the AI returns when tailoring: suggestions against the base CV, not a finished CV. */
public record TailorOutput(
        Suggestion summary,
        @JsonPropertyDescription("One entry per base role, in base order, with the bullets to show for it.")
        List<RoleChoice> roles,
        @JsonPropertyDescription("Skill groups reordered (and trimmed) for this job. Only skills from the base CV.")
        List<MasterCv.SkillGroup> skills,
        @JsonPropertyDescription("0-100: how well the base CV, unchanged, matches the job")
        int baseScore
) {
    public enum Kind { UNCHANGED, REPHRASE, CONFIRM }

    public record Suggestion(
            @JsonPropertyDescription("The exact text from the base CV this item is based on")
            String original,
            @JsonPropertyDescription("The proposed text. Same as original when kind is UNCHANGED")
            String suggested,
            @JsonPropertyDescription("UNCHANGED: keep as is. REPHRASE: same facts, better wording. CONFIRM: the new wording states something the base only implies; the user must confirm it is true")
            Kind kind,
            @JsonPropertyDescription("One short sentence: why this change helps for this job. Empty for UNCHANGED")
            String reason,
            @JsonPropertyDescription("0-8: estimated match points gained if accepted. 0 for UNCHANGED")
            int scoreGain,
            @JsonPropertyDescription("Ids of the job requirements this item helps cover, e.g. [\"r2\"]")
            List<String> requirementIds) {}

    public record RoleChoice(
            @JsonPropertyDescription("0-based index of the role in the base CV's experience list")
            int sourceIndex,
            @JsonPropertyDescription("Bullets to show for this role, most relevant first. Drop irrelevant ones.")
            List<Suggestion> bullets) {}
}
