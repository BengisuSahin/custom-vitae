package com.customvitae.master;

import com.customvitae.ai.CvAi;
import com.customvitae.cv.MasterCv;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class MasterService {
    private final MasterProfileRepository repo;
    private final ObjectMapper mapper;
    private final CvAi ai;

    public MasterService(MasterProfileRepository repo, ObjectMapper mapper, CvAi ai) {
        this.repo = repo;
        this.mapper = mapper;
        this.ai = ai;
    }

    public record Stats(int roles, int bullets, int skills) {}
    public record MasterDto(MasterCv cv, Instant updatedAt, String legacyText, Stats stats) {}

    @Transactional(readOnly = true)
    public MasterDto get() {
        MasterProfile p = repo.findById(1L).orElseGet(MasterProfile::new);
        return toDto(p);
    }

    @Transactional(readOnly = true)
    public MasterCv current() {
        return read(repo.findById(1L).orElseGet(MasterProfile::new));
    }

    @Transactional(readOnly = true)
    public Instant updatedAt() {
        return repo.findById(1L).map(MasterProfile::getUpdatedAt).orElse(null);
    }

    @Transactional
    public MasterDto save(MasterCv cv) {
        MasterProfile p = repo.findById(1L).orElseGet(MasterProfile::new);
        p.setCvJson(write((cv == null ? MasterCv.empty() : cv).normalized()));
        repo.save(p);
        return toDto(p);
    }

    /** AI-parses pasted text. Does not save: the user reviews it first. */
    public MasterCv importText(String text) {
        return ai.importMaster(text);
    }

    private MasterDto toDto(MasterProfile p) {
        MasterCv cv = read(p);
        boolean hasLegacy = p.getLegacyText() != null && !p.getLegacyText().isBlank() && cv.isBlank();
        return new MasterDto(cv, p.getCvJson() == null ? null : p.getUpdatedAt(),
                hasLegacy ? p.getLegacyText() : null,
                new Stats(cv.experience().size(), cv.bulletCount(), cv.skillCount()));
    }

    private MasterCv read(MasterProfile p) {
        if (p.getCvJson() == null || p.getCvJson().isBlank()) return MasterCv.empty();
        try {
            return mapper.readValue(p.getCvJson(), MasterCv.class).normalized();
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Corrupt master CV", e);
        }
    }

    private String write(MasterCv cv) {
        try {
            return mapper.writeValueAsString(cv);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
