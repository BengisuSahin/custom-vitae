package com.customvitae;

import com.customvitae.ai.CvAi;
import com.customvitae.ai.TailorOutput;
import com.customvitae.ai.TailorOutput.Kind;
import com.customvitae.ai.TailorOutput.Suggestion;
import com.customvitae.application.CvVersion;
import com.customvitae.application.JobApplication;
import com.customvitae.application.JobApplicationRepository;
import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:flow;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@DirtiesContext
class ApplicationFlowTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JobApplicationRepository apps;
    @Autowired TransactionTemplate tx;
    @MockitoBean CvAi ai;

    static final MasterCv MASTER = new MasterCv(
            new MasterCv.Header("Ada Lovelace", "Engineering Manager", "ada@example.com", "", "Amsterdam", List.of()),
            "Backend engineer turned manager.",
            List.of(new MasterCv.Role("Engineering Manager", "Bitvavo", "Amsterdam", "2026", "Present",
                            List.of("Lead the transfers team.", "Built node integrations.", "Own wallet sweeps.")),
                    new MasterCv.Role("Engineer", "OldCo", "Utrecht", "2018", "2025", List.of("Wrote Java services."))),
            List.of(new MasterCv.SkillGroup("Tech", List.of("Java", "Kotlin", "SQL"))),
            List.of(), List.of(), List.of(), List.of());

    static final JobAnalysis ANALYSIS = new JobAnalysis("Lumen Bank", "Head of Backend", "Amsterdam", "Hybrid", "Director",
            List.of(new JobAnalysis.Requirement("x", "Kafka", JobAnalysis.Importance.MUST, JobAnalysis.Coverage.PARTIAL, "Implied."),
                    new JobAnalysis.Requirement("y", "Hiring managers", JobAnalysis.Importance.MUST, JobAnalysis.Coverage.GAP, "Missing.")),
            List.of(new JobAnalysis.Keyword("Java", true)), 71, 84, 88);

    static final TailorOutput TAILOR = new TailorOutput(
            new Suggestion("Backend engineer turned manager.", "Engineering manager leading regulated payment teams.",
                    Kind.REPHRASE, "Leads with leadership.", 4, List.of("r1")),
            List.of(new TailorOutput.RoleChoice(0, List.of(
                    new Suggestion("Lead the transfers team.", "Lead the Crypto Transfers team.", Kind.REPHRASE, "Specific.", 3, List.of()),
                    new Suggestion("Own wallet sweeps.", "Own wallet sweeps.", Kind.UNCHANGED, "", 0, List.of()),
                    new Suggestion("Ran Kafka at scale.", "Ran Kafka at scale.", Kind.UNCHANGED, "", 5, List.of("r1"))))),
            List.of(new MasterCv.SkillGroup("Tech", List.of("Kotlin", "Java", "Rust"))),
            70);

    @Test
    void fullFlow() throws Exception {
        when(ai.analyze(any(), anyString())).thenReturn(ANALYSIS);
        when(ai.tailor(any(), any(), anyString(), anyString())).thenReturn(TAILOR);

        // No master CV yet -> helpful error
        mvc.perform(post("/api/applications").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"jobPostText\":\"We need Java\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("master CV")));

        mvc.perform(put("/api/master").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(MASTER)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stats.roles").value(2))
                .andExpect(jsonPath("$.stats.bullets").value(4))
                .andExpect(jsonPath("$.stats.skills").value(3));

        // Analyse: company/role from the analysis, requirement ids renumbered
        String created = mvc.perform(post("/api/applications").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"jobPostText\":\"We need Java\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.company").value("Lumen Bank"))
                .andExpect(jsonPath("$.analysis.requirements[0].id").value("r1"))
                .andExpect(jsonPath("$.masterSnapshot.header.fullName").value("Ada Lovelace"))
                .andReturn().getResponse().getContentAsString();
        long appId = mapper.readTree(created).get("id").asLong();

        // Tailor -> v1 with suggestions checked against the base CV
        String v1 = mvc.perform(post("/api/applications/" + appId + "/versions").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emphasis\":\"Leadership and scale\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versionNumber").value(1))
                .andExpect(jsonPath("$.baseLabel").value("Master CV"))
                .andExpect(jsonPath("$.score").value(70))
                .andExpect(jsonPath("$.content.summary.kind").value("REPHRASE"))
                .andExpect(jsonPath("$.content.summary.decision").value("PENDING"))
                // every base role kept, in base order
                .andExpect(jsonPath("$.content.experience.length()").value(2))
                .andExpect(jsonPath("$.content.experience[1].company").value("OldCo"))
                // invented bullet must be confirmed and has no original
                .andExpect(jsonPath("$.content.experience[0].bullets[2].kind").value("CONFIRM"))
                .andExpect(jsonPath("$.content.experience[0].bullets[2].original").value(""))
                // skill not in the master CV is dropped
                .andExpect(jsonPath("$.content.skills[0].items.length()").value(2))
                .andExpect(jsonPath("$.content.skillsReordered").value(true))
                .andReturn().getResponse().getContentAsString();
        JsonNode v1Node = mapper.readTree(v1);
        long v1Id = v1Node.get("id").asLong();

        // Accept the summary suggestion (autosave) -> score goes up
        ObjectNode content = (ObjectNode) v1Node.get("content");
        ((ObjectNode) content.get("summary")).put("decision", "ACCEPTED");
        mvc.perform(put("/api/versions/" + v1Id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("content", content))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(74));

        // Send -> locked, application becomes Applied
        mvc.perform(post("/api/versions/" + v1Id + "/send")).andExpect(jsonPath("$.sentAt").isNotEmpty());
        mvc.perform(put("/api/versions/" + v1Id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("content", content))))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/versions/" + v1Id)).andExpect(status().isConflict());
        mvc.perform(get("/api/applications/" + appId)).andExpect(jsonPath("$.status").value("APPLIED"));

        // New draft from the sent version keeps the accepted text
        mvc.perform(post("/api/versions/" + v1Id + "/copy"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versionNumber").value(2))
                .andExpect(jsonPath("$.sentAt").doesNotExist())
                .andExpect(jsonPath("$.content.summary.decision").value("ACCEPTED"));

        // Another application can start from v1
        String created2 = mvc.perform(post("/api/applications").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"jobPostText\":\"Another job\"}")).andReturn().getResponse().getContentAsString();
        long app2 = mapper.readTree(created2).get("id").asLong();
        mvc.perform(post("/api/applications/" + app2 + "/versions").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseVersionId\":" + v1Id + "}"))
                .andExpect(jsonPath("$.baseLabel").value("Lumen Bank v1"));

        mvc.perform(get("/api/overview"))
                .andExpect(jsonPath("$.applications[?(@.id == " + appId + ")].latest.versionNumber").value(2))
                .andExpect(jsonPath("$.applications[?(@.id == " + app2 + ")].versionCount").value(1));
    }

    @Test
    void versionsFromEarlierReleasesStillOpen() throws Exception {
        String legacyJson = """
                {"header":{"fullName":"Old Me","headline":"","email":"","phone":"","location":"","links":[]},
                 "summary":"Old summary","skills":[{"category":"Tech","items":["Java"]}],
                 "experience":[{"title":"Dev","company":"Acme","location":"","startDate":"2020","endDate":"2022","bullets":["Did things"]}],
                 "education":[],"projects":[],"certifications":[],"languages":[],
                 "insights":{"matchScore":77}}""";
        Long vid = tx.execute(s -> {
            JobApplication app = new JobApplication();
            app.setCompany("Acme");
            app.setRole("Dev");
            app.setJobPostText("Old post");
            apps.save(app);
            CvVersion v = new CvVersion(app, 1, "AI generated", null, legacyJson);
            app.getVersions().add(v);
            apps.save(app);
            apps.flush();
            return app.getVersions().getFirst().getId();
        });
        mvc.perform(get("/api/versions/" + vid))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(77))
                .andExpect(jsonPath("$.content.summary.original").value("Old summary"))
                .andExpect(jsonPath("$.content.summary.kind").value("UNCHANGED"))
                .andExpect(jsonPath("$.content.experience[0].bullets[0].suggested").value("Did things"));
        assertThat(vid).isNotNull();
    }
}
