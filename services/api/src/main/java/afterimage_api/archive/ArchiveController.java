package afterimage_api.archive;

import jakarta.validation.constraints.*;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static afterimage_api.archive.Archive.*;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

@RestController
@RequestMapping("/api")
public class ArchiveController {
    private final ArchiveRepository archive;

    public ArchiveController(ArchiveRepository archive) {
        this.archive = archive;
    }

    @GetMapping("/collections")
    public Page<Collection> collections(@RequestParam(required = false) @Positive Long designerId,
            @RequestParam(required = false) String season, @RequestParam(required = false) @Min(1800) @Max(2100) Integer year,
            @RequestParam(defaultValue = "0") @Min(0) int page, @RequestParam(defaultValue = "24") @Min(1) @Max(100) int size) {
        validateSeason(season);
        return archive.collections(designerId, season, year, page, size);
    }

    @GetMapping("/collections/{id}")
    public Collection collection(@PathVariable long id) {
        return archive.collection(id);
    }

    @GetMapping("/looks")
    public Page<Look> looks(@RequestParam(required = false) @Size(max = 200) String q,
            @RequestParam(required = false) @Positive Long designerId,
            @RequestParam(required = false) @Positive Long collectionId,
            @RequestParam(required = false) String season, @RequestParam(required = false) @Min(1800) @Max(2100) Integer year,
            @RequestParam(required = false) @Pattern(regexp = "(color|silhouette|material|aesthetic|detail):[a-z0-9-]{1,80}") String attribute,
            @RequestParam(defaultValue = "0") @Min(0) int page, @RequestParam(defaultValue = "24") @Min(1) @Max(100) int size,
            @RequestParam(defaultValue = "newest") @Pattern(regexp = "newest|oldest|look-number") String sort) {
        validateSeason(season);
        return archive.looks(q, designerId, collectionId, season, year, attribute, page, size, sort);
    }

    @GetMapping("/looks/{id}")
    public Look look(@PathVariable long id) {
        return archive.look(id);
    }

    @GetMapping("/images/{id}")
    public ResponseEntity<byte[]> image(@PathVariable long id) {
        ImageContent image = archive.image(id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff").contentType(MediaType.parseMediaType(image.mediaType()))
                .body(image.content());
    }

    private static void validateSeason(String season) {
        if (season != null && !SEASONS.contains(season)) {
            throw new ResponseStatusException(BAD_REQUEST,
                    "Season must be spring-summer, fall-winter, resort, pre-fall or other");
        }
    }
}

