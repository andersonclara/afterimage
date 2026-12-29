package afterimage_api.archive;

import java.util.List;
import java.util.Optional;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/garments")
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class GarmentController {
    record Garment(long id, String externalId, String accession, String title, String dateLabel,
                   Integer earliestYear, Integer latestYear, String creators, String materials,
                   String credit, String citation, String licenseUrl, String policyUrl,
                   String apiUrl, boolean searchable, boolean redistributable) {}
    record Matches(String version, List<Garment> items) {}

    private final JdbcClient db;
    private final SimilarityController similarity;

    public GarmentController(JdbcClient db, SimilarityController similarity) {
        this.db = db;
        this.similarity = similarity;
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Garment was not found");
    }

    private static <T> ResponseEntity<T> respond(T data) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }

    @GetMapping
    public ResponseEntity<List<Garment>> browse(@RequestParam(defaultValue = "") String q, @RequestParam(defaultValue="0") int page) {
        return respond(db.sql("""
            SELECT * FROM visible_garments
            WHERE strpos(lower(concat_ws(' ',title,creators,materials,date_label,accession,external_id)),
                         lower(:query)) > 0
            ORDER BY earliest_year NULLS LAST, id LIMIT 24 OFFSET :offset
            """).param("query", q.strip()).param("offset",Math.max(0L,(long)page*24)).query(Garment.class).list());
    }

    private Garment record(long id) {
        return db.sql("SELECT * FROM visible_garments WHERE id=?").param(id)
                .query(Garment.class).optional().orElseThrow(GarmentController::missing);
    }

    @GetMapping("/{id}")
    public ResponseEntity<Garment> detail(@PathVariable long id) {
        return respond(record(id));
    }

    @GetMapping("/{id}/image")
    public ResponseEntity<byte[]> image(@PathVariable long id) {
        return db.sql("""
            SELECT b.content,b.media_type FROM visible_garments g
            JOIN image_blobs b ON b.sha256=g.digest WHERE g.id=?
            """).param(id).query((rs, row) -> ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(rs.getString(2))).body(rs.getBytes(1)))
                .optional().orElseThrow(GarmentController::missing);
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<byte[]> download(@PathVariable long id) {
        if (!record(id).redistributable()) throw missing();
        var image = image(id);
        return ResponseEntity.ok().headers(image.getHeaders())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=garment-" + id + ".jpg")
                .body(image.getBody());
    }

    private Optional<String> digest(long id) {
        return db.sql("SELECT digest FROM visible_garments WHERE id=? AND searchable")
                .param(id).query(String.class).optional();
    }

    @GetMapping("/{id}/similar")
    public ResponseEntity<Matches> similar(@PathVariable long id) {
        var ranking = similarity.rank(-id, digest(id).orElseThrow(GarmentController::missing));
        var items = ranking.matches().stream().limit(12)
                .filter(hit -> hit.id() < 0 && hit.id() != -id)
                .filter(hit -> digest(-hit.id()).filter(hash -> hash.equals(hit.sha256())).isPresent())
                .map(hit -> -hit.id()).distinct().limit(6).map(this::record).toList();
        return respond(new Matches(ranking.version(), items));
    }
}
