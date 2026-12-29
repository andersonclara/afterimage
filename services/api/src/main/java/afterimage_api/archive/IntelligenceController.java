package afterimage_api.archive;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class IntelligenceController {
    private final JdbcClient db;
    private final RestClient client;
    private final boolean enabled;

    public IntelligenceController(JdbcClient db, @Value("${afterimage.dna.enabled:false}") boolean enabled) {
        this.db = db;
        this.enabled = enabled;
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(2)).build());
        factory.setReadTimeout(Duration.ofSeconds(60));
        client = RestClient.builder().baseUrl("http://127.0.0.1:8091").requestFactory(factory).build();
    }

    record Edition(long id, String house, String title, String season, int year, String kind,
                   String source, String designer, String director, String week, String city,
                   String showDate, String scheduled, String calendar, String added, long looks) {}
    record Picture(long key, String digest, String title, String image, String credit, String creator,
                   String dateLabel, Integer firstYear, Integer lastYear, Long collectionId, String source,
                   String license) {}
    record Observation(long key, String dimension, String label, String model) {}
    record Catalog(List<Edition> editions, List<Picture> pictures, List<Observation> candidates) {}
    record Match(Picture picture, double score) {}

    private static final String PICTURES = """
        SELECT l.id AS key, a.sha256 AS digest,l.title, '/api/images/'||i.id AS image,
               i.credit,d.name AS creator,c.year::text AS date_label,c.year AS first_year,
               c.year AS last_year,c.id AS collection_id,i.source_url AS source,i.license
        FROM runway_access a JOIN looks l ON a.id=l.id JOIN image_assets i ON i.id=l.image_asset_id
        JOIN collections c ON c.id=l.collection_id JOIN designers d ON d.id=c.designer_id
        WHERE a.searchable
        UNION ALL
        SELECT -id,digest,title,'/api/garments/'||id||'/image',credit,creators,date_label,
               earliest_year,latest_year,NULL,citation,license_url FROM visible_garments WHERE searchable
        ORDER BY key
        """;

    @GetMapping("/runway")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public ResponseEntity<Catalog> runway() {
        var editions = db.sql("""
            SELECT c.id,d.name AS house,c.title,c.season,c.year,c.collection_type AS kind,c.source_url AS source,
                e.designer_credit AS designer,e.director_credit AS director,e.fashion_week AS week,e.city,
                e.show_date::text AS show_date,e.scheduled_date::text AS scheduled,e.calendar_url AS calendar,
                e.added_at::text AS added,
                (SELECT count(*) FROM looks l JOIN runway_access a ON l.id=a.id WHERE l.collection_id=c.id) AS looks
            FROM runway_editions e JOIN collections c ON c.id=e.collection_id
            JOIN designers d ON d.id=c.designer_id WHERE NOT c.development_fixture
            ORDER BY c.year DESC,coalesce(e.show_date,e.scheduled_date) DESC NULLS LAST,c.id
            """).query(Edition.class).list();
        var pictures = db.sql(PICTURES).query(Picture.class).list();
        var candidates = db.sql("""
            SELECT o.look_id AS key,o.dimension,o.label,o.model FROM runway_observations o
            JOIN runway_access a ON a.id=o.look_id AND a.sha256=o.sha256 WHERE a.searchable
            UNION ALL SELECT -g.id,v.dimension,v.label,v.model FROM visible_garments g
            JOIN visual_candidates v ON v.digest=g.digest WHERE g.searchable
            """).query(Observation.class).list();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Catalog(editions,pictures,candidates));
    }

    @GetMapping("/dna/{key}")
    public ResponseEntity<List<Match>> compare(@PathVariable long key) {
        if (!enabled) throw unavailable();
        Picture query = db.sql("SELECT * FROM (" + PICTURES + ") p WHERE key=?").param(key)
                .query(Picture.class).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return search(client.get().uri("/compare/{id}?sha256={hash}", key, query.digest()), query);
    }

    @PostMapping(value="/dna", consumes={"image/jpeg","image/png"})
    public ResponseEntity<List<Match>> upload(HttpServletRequest request) throws IOException {
        if (!enabled) throw unavailable();
        byte[] bytes = request.getInputStream().readNBytes(4_000_001);
        if (bytes.length > 4_000_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        return search(client.post().uri("/compare").contentType(MediaType.APPLICATION_OCTET_STREAM).body(bytes), null);
    }

    private ResponseEntity<List<Match>> search(RestClient.RequestHeadersSpec<?> call, Picture query) {
        try {
            var ranking = call.retrieve().body(SimilarityController.Ranking.class);
            if (ranking == null || ranking.matches() == null) throw unavailable();
            Map<Long,Picture> current = db.sql(PICTURES).query(Picture.class).list().stream()
                    .collect(Collectors.toMap(Picture::key, Function.identity()));
            if (query != null && !query.equals(current.get(query.key()))) throw unavailable();
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ranking.matches().stream()
                    .filter(hit -> query == null || hit.id() != query.key())
                    .filter(hit -> current.containsKey(hit.id()) && current.get(hit.id()).digest().equals(hit.sha256()))
                    .map(hit -> new Match(current.get(hit.id()), hit.score())).toList());
        } catch (HttpClientErrorException.BadRequest error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use a valid JPEG or PNG below 12 megapixels");
        } catch (RestClientException error) {
            throw unavailable();
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Visual search unavailable");
    }
}
