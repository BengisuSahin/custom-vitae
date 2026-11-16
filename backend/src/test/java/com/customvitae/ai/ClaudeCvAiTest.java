package com.customvitae.ai;

import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ClaudeCvAiTest {
    @Test
    void allOutputSchemasAreAcceptedByStructuredOutputs() {
        // Building params derives and locally validates each JSON schema; no network call.
        var ai = new ClaudeCvAi(new ObjectMapper(), "claude-opus-5-5", 32000);
        assertThat(ai.buildParams("x", MasterCv.class)).isNotNull();
        assertThat(ai.buildParams("x", JobAnalysis.class)).isNotNull();
        assertThat(ai.buildParams("x", TailorOutput.class)).isNotNull();
    }
}
