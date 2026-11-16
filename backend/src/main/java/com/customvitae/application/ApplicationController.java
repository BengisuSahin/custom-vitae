package com.customvitae.application;

import com.customvitae.application.Dtos.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApplicationController {
    private final ApplicationService service;

    public ApplicationController(ApplicationService service) { this.service = service; }

    @GetMapping("/overview")
    public Overview overview() { return service.overview(); }

    /** Reads and analyses a job post, creating the application. */
    @PostMapping("/applications")
    @ResponseStatus(HttpStatus.CREATED)
    public ApplicationDetail analyze(@RequestBody AnalyzeRequest req) { return service.analyze(req); }

    @GetMapping("/applications/{id}")
    public ApplicationDetail get(@PathVariable Long id) { return service.get(id); }

    @PatchMapping("/applications/{id}")
    public ApplicationDetail update(@PathVariable Long id, @RequestBody UpdateApplicationRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/applications/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) { service.delete(id); }

    @PostMapping("/applications/{id}/analysis")
    public ApplicationDetail reanalyze(@PathVariable Long id) { return service.reanalyze(id); }

    @PostMapping("/applications/{id}/versions")
    @ResponseStatus(HttpStatus.CREATED)
    public VersionDto tailor(@PathVariable Long id, @RequestBody(required = false) TailorRequest req) {
        return service.tailor(id, req);
    }

    @GetMapping("/versions/{versionId}")
    public VersionDto getVersion(@PathVariable Long versionId) { return service.getVersion(versionId); }

    @PutMapping("/versions/{versionId}")
    public VersionDto save(@PathVariable Long versionId, @RequestBody SaveVersionRequest req) {
        return service.saveDraft(versionId, req);
    }

    @PostMapping("/versions/{versionId}/send")
    public VersionDto send(@PathVariable Long versionId) { return service.send(versionId); }

    @PostMapping("/versions/{versionId}/copy")
    @ResponseStatus(HttpStatus.CREATED)
    public VersionDto copy(@PathVariable Long versionId) { return service.copy(versionId); }

    @DeleteMapping("/versions/{versionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteVersion(@PathVariable Long versionId) { service.deleteVersion(versionId); }
}
