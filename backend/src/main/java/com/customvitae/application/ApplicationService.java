package com.customvitae.application;

import com.customvitae.ai.CvAi;
import com.customvitae.ai.JobPostFetcher;
import com.customvitae.ai.TailorOutput;
import com.customvitae.application.Dtos.*;
import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;
import com.customvitae.cv.VersionContent;
import com.customvitae.cv.VersionContent.Item;
import com.customvitae.cv.VersionContent.Kind;
import com.customvitae.master.MasterService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class ApplicationService {
    private final JobApplicationRepository applications;
    private final CvVersionRepository versions;
    private final MasterService master;
    private final CvAi ai;
    private final JobPostFetcher fetcher;
    private final ObjectMapper mapper;

    public ApplicationService(JobApplicationRepository applications, CvVersionRepository versions,
                              MasterService master, CvAi ai, JobPostFetcher fetcher, ObjectMapper mapper) {
        this.applications = applications;
        this.versions = versions;
        this.master = master;
        this.ai = ai;
        this.fetcher = fetcher;
        this.mapper = mapper;
    }

    // ---------------------------------------------------------------- reads

    @Transactional(readOnly = true)
    public Overview overview() {
        Instant masterUpdated = master.updatedAt();
        List<JobApplication> all = applications.findAllByOrderByUpdatedAtDesc();
        int sentBefore = masterUpdated == null ? 0 : (int) all.stream()
                .flatMap(a -> a.getVersions().stream())
                .filter(v -> v.getSentAt() != null && v.getSentAt().isBefore(masterUpdated))
                .count();
        return new Overview(all.stream().map(this::toSummary).toList(), masterUpdated, sentBefore);
    }

    @Transactional(readOnly = true)
    public ApplicationDetail get(Long id) {
        return toDetail(find(id));
    }

    @Transactional(readOnly = true)
    public VersionDto getVersion(Long versionId) {
        return toDto(findVersion(versionId));
    }

    // ---------------------------------------------------------------- application lifecycle

    /** Step 1-2: read the job post (from text or link), analyse it against the master CV, save the application. */
    @Transactional
    public ApplicationDetail analyze(AnalyzeRequest req) {
        MasterCv cv = requireMaster();
        String url = req == null || req.jobUrl() == null ? "" : req.jobUrl().trim();
        String text = req == null || req.jobPostText() == null ? "" : req.jobPostText().trim();
        if (text.isEmpty() && url.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Paste the job post or add a link to it.");
        }
        if (text.isEmpty()) text = fetcher.fetchText(url);

        JobAnalysis analysis = normalize(ai.analyze(cv, text));

        JobApplication app = new JobApplication();
        app.setJobUrl(url.isEmpty() ? null : url);
        app.setJobPostText(text);
        app.setMasterSnapshotJson(write(cv));
        applyAnalysis(app, analysis);
        applications.save(app);
        return toDetail(app);
    }

    /** Re-runs the analysis (used for applications made before analysis existed). */
    @Transactional
    public ApplicationDetail reanalyze(Long id) {
        JobApplication app = find(id);
        MasterCv base = snapshotOrCurrent(app);
        if (app.getMasterSnapshotJson() == null) app.setMasterSnapshotJson(write(base));
        applyAnalysis(app, normalize(ai.analyze(base, app.getJobPostText())));
        return toDetail(app);
    }

    @Transactional
    public ApplicationDetail update(Long id, UpdateApplicationRequest req) {
        JobApplication app = find(id);
        if (req.company() != null) app.setCompany(req.company());
        if (req.role() != null) app.setRole(req.role());
        if (req.location() != null) app.setLocation(req.location());
        if (req.status() != null) app.setStatus(req.status());
        return toDetail(app);
    }

    @Transactional
    public void delete(Long id) {
        applications.delete(find(id));
    }

    // ---------------------------------------------------------------- versions

    /** Step 3: ask AI for tailoring suggestions on top of the master snapshot or another version. */
    @Transactional
    public VersionDto tailor(Long applicationId, TailorRequest req) {
        JobApplication app = find(applicationId);
        JobAnalysis analysis = readAnalysis(app);
        if (analysis == null) {
            analysis = normalize(ai.analyze(snapshotOrCurrent(app), app.getJobPostText()));
            applyAnalysis(app, analysis);
        }

        MasterCv base;
        String baseLabel;
        if (req != null && req.baseVersionId() != null) {
            CvVersion v = findVersion(req.baseVersionId());
            base = readContent(v).toFinalCv();
            baseLabel = v.getApplication().getCompany() + " v" + v.getVersionNumber();
        } else {
            base = snapshotOrCurrent(app);
            baseLabel = "Master CV";
        }
        if (base.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The CV to start from is empty.");
        }

        String emphasis = req == null || req.emphasis() == null || req.emphasis().isBlank() ? "Balanced" : req.emphasis();
        TailorOutput out = ai.tailor(base, analysis, app.getJobPostText(), emphasis);
        VersionContent content = assemble(base, out);

        String note = "Generated from " + baseLabel + " · emphasis: " + emphasis.toLowerCase(Locale.ROOT);
        return toDto(addVersion(app, content, note, baseLabel));
    }

    /** Autosave of a draft. Sent versions are locked. */
    @Transactional
    public VersionDto saveDraft(Long versionId, SaveVersionRequest req) {
        CvVersion v = findVersion(versionId);
        if (v.isLocked()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "v" + v.getVersionNumber() + " was sent and is locked. Start a new draft to make changes.");
        }
        if (req == null || req.content() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "content is required");
        }
        v.setContentJson(write(req.content().withIds()));
        if (req.note() != null && !req.note().isBlank()) v.setNote(truncate(req.note().trim(), 900));
        v.getApplication().touch();
        return toDto(v);
    }

    /** Freezes the version as the copy the employer received. */
    @Transactional
    public VersionDto send(Long versionId) {
        CvVersion v = findVersion(versionId);
        if (v.isLocked()) return toDto(v);
        v.markSent();
        JobApplication app = v.getApplication();
        if (app.getStatus() == ApplicationStatus.DRAFT) app.setStatus(ApplicationStatus.APPLIED);
        app.touch();
        return toDto(v);
    }

    /** New draft with the same content as an existing version (sent or not). */
    @Transactional
    public VersionDto copy(Long versionId) {
        CvVersion src = findVersion(versionId);
        JobApplication app = src.getApplication();
        return toDto(addVersion(app, readContent(src), "Draft from v" + src.getVersionNumber(),
                "v" + src.getVersionNumber()));
    }

    @Transactional
    public void deleteVersion(Long versionId) {
        CvVersion v = findVersion(versionId);
        if (v.isLocked()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Sent versions are kept as a record and can't be deleted.");
        }
        JobApplication app = v.getApplication();
        app.getVersions().remove(v);
        app.touch();
    }

    // ---------------------------------------------------------------- assembly

    /** Turns the AI's suggestions into a version, checking them against the base CV. */
    VersionContent assemble(MasterCv baseCv, TailorOutput out) {
        MasterCv base = baseCv.normalized();

        Item summary = toItem(out.summary(), base.summary(), Set.of(base.summary()));

        // Every base role stays (in base order) so the CV has no unexplained gaps; the AI chooses bullets.
        Map<Integer, TailorOutput.RoleChoice> choices = new HashMap<>();
        if (out.roles() != null) {
            for (TailorOutput.RoleChoice c : out.roles()) {
                if (c != null && c.sourceIndex() >= 0 && c.sourceIndex() < base.experience().size()) {
                    choices.putIfAbsent(c.sourceIndex(), c);
                }
            }
        }
        List<VersionContent.RoleBlock> roles = new ArrayList<>();
        for (int i = 0; i < base.experience().size(); i++) {
            MasterCv.Role r = base.experience().get(i);
            TailorOutput.RoleChoice c = choices.get(i);
            List<Item> bullets = new ArrayList<>();
            if (c == null || c.bullets() == null || c.bullets().isEmpty()) {
                r.bullets().forEach(b -> bullets.add(Item.unchanged(b)));
            } else {
                Set<String> known = new HashSet<>(r.bullets());
                for (TailorOutput.Suggestion s : c.bullets()) {
                    if (s != null) bullets.add(toItem(s, null, known));
                }
            }
            roles.add(new VersionContent.RoleBlock(r.title(), r.company(), r.location(), r.startDate(), r.endDate(), bullets));
        }

        List<MasterCv.SkillGroup> skills = filterSkills(out.skills(), base.skills());
        boolean reordered = !flatten(skills).equals(flatten(base.skills()));

        return new VersionContent(base.header(), summary, roles, skills, reordered, base.education(),
                base.projects(), base.certifications(), base.languages(), List.of(),
                clamp(out.baseScore(), 0, 100)).withIds();
    }

    /** One suggestion. Text that doesn't come from the base CV must be confirmed by the user before it shows. */
    private Item toItem(TailorOutput.Suggestion s, String forcedOriginal, Set<String> knownTexts) {
        if (s == null) return Item.unchanged(forcedOriginal == null ? "" : forcedOriginal);
        String original = forcedOriginal != null ? forcedOriginal : nz(s.original());
        String suggested = nz(s.suggested()).isBlank() ? original : nz(s.suggested());
        List<String> reqs = s.requirementIds() == null ? List.of() : s.requirementIds();
        int gain = clamp(s.scoreGain(), 0, 10);

        if (!knownTexts.contains(original)) {
            // The AI quoted text that isn't in the base CV: show it only if the user accepts it.
            return new Item(null, "", suggested, Kind.CONFIRM,
                    nz(s.reason()).isBlank() ? "Not found word-for-word in your CV. Accept only if it's true." : s.reason(),
                    gain, reqs, null);
        }
        if (s.kind() == TailorOutput.Kind.UNCHANGED || suggested.equals(original)) {
            return Item.unchanged(original);
        }
        Kind kind = s.kind() == TailorOutput.Kind.CONFIRM ? Kind.CONFIRM : Kind.REPHRASE;
        return new Item(null, original, suggested, kind, nz(s.reason()), gain, reqs, null);
    }

    private static List<MasterCv.SkillGroup> filterSkills(List<MasterCv.SkillGroup> proposed, List<MasterCv.SkillGroup> base) {
        Set<String> allowed = new HashSet<>();
        base.forEach(g -> g.items().forEach(i -> allowed.add(i.trim().toLowerCase(Locale.ROOT))));
        if (proposed == null) return base;
        List<MasterCv.SkillGroup> out = new ArrayList<>();
        for (MasterCv.SkillGroup g : proposed) {
            if (g == null || g.items() == null) continue;
            List<String> items = g.items().stream()
                    .filter(i -> i != null && allowed.contains(i.trim().toLowerCase(Locale.ROOT))).toList();
            if (!items.isEmpty()) out.add(new MasterCv.SkillGroup(nz(g.category()), items));
        }
        return out.isEmpty() ? base : out;
    }

    private static List<String> flatten(List<MasterCv.SkillGroup> groups) {
        return groups.stream().flatMap(g -> g.items().stream()).toList();
    }

    // ---------------------------------------------------------------- helpers

    private CvVersion addVersion(JobApplication app, VersionContent content, String note, String baseLabel) {
        CvVersion v = new CvVersion(app, app.nextVersionNumber(), truncate(note, 900), baseLabel, write(content));
        app.getVersions().addFirst(v);
        app.touch();
        return versions.save(v);
    }

    private MasterCv requireMaster() {
        MasterCv cv = master.current();
        if (cv.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Set up your master CV first: every tailored version is built from it.");
        }
        return cv;
    }

    private MasterCv snapshotOrCurrent(JobApplication app) {
        if (app.getMasterSnapshotJson() != null) return read(app.getMasterSnapshotJson(), MasterCv.class).normalized();
        return requireMaster();
    }

    private void applyAnalysis(JobApplication app, JobAnalysis a) {
        app.setAnalysisJson(write(a));
        if (isBlank(app.getCompany())) app.setCompany(isBlank(a.company()) ? "Untitled company" : a.company());
        if (isBlank(app.getRole())) app.setRole(isBlank(a.role()) ? "Untitled role" : a.role());
        if (isBlank(app.getLocation())) app.setLocation(nz(a.location()));
        app.setWorkMode(nz(a.workMode()));
        app.setSeniority(nz(a.seniority()));
    }

    /** Stable requirement ids (r1, r2, ...) and sane scores. */
    private static JobAnalysis normalize(JobAnalysis a) {
        List<JobAnalysis.Requirement> reqs = new ArrayList<>();
        List<JobAnalysis.Requirement> src = a.requirements() == null ? List.of() : a.requirements();
        for (int i = 0; i < src.size(); i++) {
            JobAnalysis.Requirement r = src.get(i);
            reqs.add(new JobAnalysis.Requirement("r" + (i + 1), nz(r.text()),
                    r.importance() == null ? JobAnalysis.Importance.MUST : r.importance(),
                    r.coverage() == null ? JobAnalysis.Coverage.GAP : r.coverage(), nz(r.evidence())));
        }
        int min = clamp(a.projectedMin(), 0, 100);
        int max = clamp(Math.max(a.projectedMax(), min), 0, 100);
        return new JobAnalysis(nz(a.company()), nz(a.role()), nz(a.location()), nz(a.workMode()), nz(a.seniority()),
                reqs, a.keywords() == null ? List.of() : a.keywords(), clamp(a.masterMatch(), 0, 100), min, max);
    }

    private JobAnalysis readAnalysis(JobApplication app) {
        return app.getAnalysisJson() == null ? null : read(app.getAnalysisJson(), JobAnalysis.class);
    }

    /** Reads a version; versions saved by earlier releases (a plain CV) open as a version with no suggestions. */
    VersionContent readContent(CvVersion v) {
        try {
            JsonNode node = mapper.readTree(v.getContentJson());
            JsonNode summary = node.get("summary");
            if (summary == null || summary.isTextual() || summary.isNull()) {
                MasterCv legacy = mapper.treeToValue(node, MasterCv.class);
                return VersionContent.fromPlainCv(legacy, node.at("/insights/matchScore").asInt(0));
            }
            return mapper.treeToValue(node, VersionContent.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Corrupt CV version " + v.getId(), e);
        }
    }

    private JobApplication find(Long id) {
        return applications.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Application not found"));
    }

    private CvVersion findVersion(Long id) {
        return versions.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Version not found"));
    }

    private VersionSummary toVersionSummary(CvVersion v) {
        VersionContent c = readContent(v);
        return new VersionSummary(v.getId(), v.getVersionNumber(), v.getNote(),
                v.getBaseLabel() == null ? "your earlier CV" : v.getBaseLabel(),
                v.getCreatedAt(), v.getUpdatedAt(), v.getSentAt(), c.score(), c.pendingCount());
    }

    private ApplicationSummary toSummary(JobApplication app) {
        JobAnalysis a = readAnalysis(app);
        VersionSummary latest = app.getVersions().isEmpty() ? null : toVersionSummary(app.getVersions().getFirst());
        return new ApplicationSummary(app.getId(), app.getCompany(), app.getRole(), nz(app.getLocation()),
                app.getStatus(), app.getCreatedAt(), app.getUpdatedAt(), a != null,
                a == null ? null : a.masterMatch(), app.getVersions().size(), latest, app.getJobUrl());
    }

    private ApplicationDetail toDetail(JobApplication app) {
        MasterCv snapshot = app.getMasterSnapshotJson() == null ? null
                : read(app.getMasterSnapshotJson(), MasterCv.class).normalized();
        return new ApplicationDetail(app.getId(), app.getCompany(), app.getRole(), nz(app.getLocation()),
                nz(app.getWorkMode()), nz(app.getSeniority()), app.getJobUrl(), app.getJobPostText(), app.getStatus(),
                app.getCreatedAt(), app.getUpdatedAt(), readAnalysis(app), snapshot,
                app.getVersions().stream().map(this::toVersionSummary).toList());
    }

    private VersionDto toDto(CvVersion v) {
        VersionContent c = readContent(v);
        return new VersionDto(v.getId(), v.getApplication().getId(), v.getVersionNumber(), v.getNote(),
                v.getBaseLabel() == null ? "your earlier CV" : v.getBaseLabel(),
                v.getCreatedAt(), v.getUpdatedAt(), v.getSentAt(), c.score(), c);
    }

    private <T> T read(String json, Class<T> type) {
        try {
            return mapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Corrupt stored data", e);
        }
    }

    private String write(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String nz(String s) { return s == null ? "" : s; }
    private static boolean isBlank(String s) { return s == null || s.isBlank(); }
    private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
    private static String truncate(String s, int max) { return s.length() <= max ? s : s.substring(0, max - 1) + "…"; }
}
