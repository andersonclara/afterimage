package afterimage_api.controller;

import afterimage_api.model.Designer;
import afterimage_api.repository.DesignerRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Year;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.*;

@RestController
@Profile("local-authoring")
@RequestMapping("/api/designers")
public class LocalDesignerController {
    private final DesignerRepository designers;
    private final byte[] token;

    public LocalDesignerController(DesignerRepository designers,
            @Value("${afterimage.authoring.token}") String token) {
        if (token.isBlank()) {
            throw new IllegalArgumentException("Set AFTERIMAGE_AUTHORING_TOKEN for local authoring");
        }
        this.designers = designers;
        this.token = token.getBytes(StandardCharsets.UTF_8);
    }

    public record CreateDesigner(@NotBlank @Size(max = 255) String name,
                                 @Size(max = 255) String country, @Min(1800) Integer yearFounded) {}

    @PostMapping
    public ResponseEntity<Designer> create(@RequestHeader(value = "Authorization", defaultValue = "") String authorization,
                                           @Valid @RequestBody CreateDesigner request) {
        if (!authorization.startsWith("Bearer ")
                || !MessageDigest.isEqual(token, authorization.substring(7).getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(FORBIDDEN, "Local authoring credentials are required");
        }
        if (request.yearFounded() != null && request.yearFounded() > Year.now().getValue()) {
            throw new ResponseStatusException(BAD_REQUEST, "yearFounded cannot be in the future");
        }
        String country = request.country() == null || request.country().isBlank() ? null : request.country().strip();
        Designer saved = designers.save(new Designer(request.name().strip(), country, request.yearFounded()));
        return ResponseEntity.created(URI.create("/api/designers/" + saved.getId())).body(saved);
    }
}

