package com.customvitae.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.StructuredMessage;
import com.anthropic.models.messages.StructuredMessageCreateParams;
import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class ClaudeCvAi implements CvAi {

    static final String SYSTEM_PROMPT = """
            You are Custom Vitae, an expert CV writer and recruiter who tailors a candidate's CV to one job post.

            Honesty rules (never break these):
            - Use only facts present in the candidate's CV. Never invent employers, titles, dates, degrees,
              certifications, tools, metrics or responsibilities.
            - You may rephrase, reorder, select and shorten. Mirror the job post's terminology only where the
              candidate's experience truthfully matches it.
            - If the job asks for something the CV does not show, say so; do not paper over it.
            - Write in the same language as the job post.
            """;

    private volatile AnthropicClient client;
    private final ObjectMapper mapper;
    private final String model;
    private final long maxTokens;

    public ClaudeCvAi(ObjectMapper mapper,
                      @Value("${customvitae.ai.model}") String model,
                      @Value("${customvitae.ai.max-tokens}") long maxTokens) {
        this.mapper = mapper;
        this.model = model;
        this.maxTokens = maxTokens;
    }

    @Override
    public MasterCv importMaster(String text) {
        return call("""
                <cv_text>
                %s
                </cv_text>

                Convert this CV text into the structured CV format. Copy facts and wording faithfully:
                keep every role, bullet, skill, degree, project, certification and language you find.
                Do not rewrite, improve, or add anything. Use empty strings or lists for missing fields.
                Group skills into sensible categories if the text does not group them.
                """.formatted(text), MasterCv.class).normalized();
    }

    @Override
    public JobAnalysis analyze(MasterCv master, String jobPost) {
        return call("""
                <master_cv>
                %s
                </master_cv>

                <job_post>
                %s
                </job_post>

                Analyse this job post against the master CV. List its requirements with how well the CV
                covers each, the keywords it uses, and realistic match scores.
                """.formatted(json(master), jobPost), JobAnalysis.class);
    }

    @Override
    public TailorOutput tailor(MasterCv base, JobAnalysis analysis, String jobPost, String emphasis) {
        return call("""
                <base_cv>
                %s
                </base_cv>

                <job_post>
                %s
                </job_post>

                <requirements>
                %s
                </requirements>

                <emphasis>%s</emphasis>

                Propose how to tailor the base CV to this job:
                - summary: rewrite it for this role (REPHRASE), or keep it (UNCHANGED).
                - roles: one entry per base role (sourceIndex), keeping the base order. For each, the bullets
                  to keep, most relevant first, each as a suggestion. "original" must be the exact base
                  bullet text. Keep 3-5 bullets for recent relevant roles, 1-2 for older ones.
                - Use CONFIRM instead of REPHRASE whenever your wording claims something the base only
                  implies (for example naming a tool or practice that is not written in the base).
                - Only suggest changes that genuinely help. Leave good bullets UNCHANGED.
                - skills: reorder groups and items by relevance; drop clearly irrelevant ones.
                - Link each suggestion to the requirement ids it helps cover.
                """.formatted(json(base), jobPost, json(analysis.requirements()),
                emphasis == null || emphasis.isBlank() ? "Balanced" : emphasis), TailorOutput.class);
    }

    // ---------------------------------------------------------------------

    /** Created on first use so the app starts before an API key is set. */
    private AnthropicClient client() {
        if (client == null) {
            synchronized (this) {
                if (client == null) {
                    try {
                        client = AnthropicOkHttpClient.fromEnv(); // reads ANTHROPIC_API_KEY
                    } catch (RuntimeException e) {
                        throw new CvGenerationException(
                                "No Anthropic API key configured. Set ANTHROPIC_API_KEY and restart the backend.", e);
                    }
                }
            }
        }
        return client;
    }

    <T> StructuredMessageCreateParams<T> buildParams(String userPrompt, Class<T> type) {
        return MessageCreateParams.builder()
                .model(model)
                .maxTokens(maxTokens)
                .system(SYSTEM_PROMPT)
                // If a safety classifier declines, the API retries on a fallback model.
                .putAdditionalHeader("anthropic-beta", "server-side-fallback-2026-07-01")
                .putAdditionalBodyProperty("fallbacks", JsonValue.from("default"))
                .addUserMessage(userPrompt)
                .outputConfig(type)
                .build();
    }

    private <T> T call(String userPrompt, Class<T> type) {
        StructuredMessage<T> response;
        try {
            response = client().messages().create(buildParams(userPrompt, type));
        } catch (RateLimitException e) {
            throw new CvGenerationException("The AI service is busy right now. Please try again in a minute.", e);
        } catch (AnthropicServiceException e) {
            if (e.statusCode() == 401 || e.statusCode() == 403) {
                throw new CvGenerationException(
                        "No valid Anthropic API key. Set ANTHROPIC_API_KEY and restart the backend.", e);
            }
            throw new CvGenerationException("The AI service returned an error (HTTP " + e.statusCode() + ").", e);
        } catch (AnthropicIoException e) {
            throw new CvGenerationException("Could not reach the AI service. Check your network connection.", e);
        }

        StopReason stop = response.stopReason().orElse(null);
        if (StopReason.REFUSAL.equals(stop)) {
            throw new CvGenerationException("The AI declined to process this request. Please review the text you provided.");
        }
        if (StopReason.MAX_TOKENS.equals(stop)) {
            throw new CvGenerationException("The AI's answer was too long and got cut off. Try a shorter CV or job post.");
        }
        return response.content().stream()
                .flatMap(block -> block.text().stream())
                .map(typed -> typed.text())
                .findFirst()
                .orElseThrow(() -> new CvGenerationException("The AI returned no content."));
    }

    private String json(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
