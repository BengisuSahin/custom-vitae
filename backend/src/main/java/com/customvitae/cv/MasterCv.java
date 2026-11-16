package com.customvitae.cv;

import java.util.ArrayList;
import java.util.List;

/**
 * A complete CV in plain form. Used for the master CV (source of truth),
 * for the snapshot taken when an application starts, and for the final text of a version.
 */
public record MasterCv(
        Header header,
        String summary,
        List<Role> experience,
        List<SkillGroup> skills,
        List<Education> education,
        List<Project> projects,
        List<String> certifications,
        List<String> languages
) {
    public record Header(String fullName, String headline, String email, String phone,
                         String location, List<String> links) {}

    public record Role(String title, String company, String location,
                       String startDate, String endDate, List<String> bullets) {}

    public record SkillGroup(String category, List<String> items) {}

    public record Education(String degree, String institution, String location,
                            String startDate, String endDate, List<String> details) {}

    public record Project(String name, String description, List<String> bullets) {}

    public static MasterCv empty() {
        return new MasterCv(new Header("", "", "", "", "", List.of()), "",
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
    }

    /** Replaces nulls with empty values so callers never null-check. */
    public MasterCv normalized() {
        Header h = header == null ? empty().header() : new Header(s(header.fullName()), s(header.headline()),
                s(header.email()), s(header.phone()), s(header.location()), l(header.links()));
        return new MasterCv(h, s(summary),
                l(experience).stream().map(r -> new Role(s(r.title()), s(r.company()), s(r.location()),
                        s(r.startDate()), s(r.endDate()), l(r.bullets()))).toList(),
                l(skills).stream().map(g -> new SkillGroup(s(g.category()), l(g.items()))).toList(),
                l(education).stream().map(e -> new Education(s(e.degree()), s(e.institution()), s(e.location()),
                        s(e.startDate()), s(e.endDate()), l(e.details()))).toList(),
                l(projects).stream().map(p -> new Project(s(p.name()), s(p.description()), l(p.bullets()))).toList(),
                l(certifications), l(languages));
    }

    public boolean isBlank() {
        MasterCv n = normalized();
        return n.header().fullName().isBlank() && n.summary().isBlank() && n.experience().isEmpty();
    }

    public int bulletCount() {
        return normalized().experience().stream().mapToInt(r -> r.bullets().size()).sum();
    }

    public int skillCount() {
        return normalized().skills().stream().mapToInt(g -> g.items().size()).sum();
    }

    static String s(String v) { return v == null ? "" : v; }
    static <T> List<T> l(List<T> v) { return v == null ? List.of() : new ArrayList<>(v); }
}
