package com.customvitae.master;

import com.customvitae.cv.MasterCv;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/master")
public class MasterController {
    private final MasterService service;

    public MasterController(MasterService service) { this.service = service; }

    public record ImportRequest(String text) {}

    @GetMapping
    public MasterService.MasterDto get() { return service.get(); }

    @PutMapping
    public MasterService.MasterDto save(@RequestBody MasterCv cv) { return service.save(cv); }

    @PostMapping("/import")
    public MasterCv importText(@RequestBody ImportRequest req) {
        if (req == null || req.text() == null || req.text().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Paste your CV text first.");
        }
        return service.importText(req.text());
    }
}
