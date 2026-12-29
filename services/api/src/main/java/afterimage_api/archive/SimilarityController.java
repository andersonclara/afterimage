package afterimage_api.archive;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class SimilarityController {
    record Hit(long id, String sha256, double score) {}
    record Ranking(String version, List<Hit> matches) {}
    record Results(String version, List<Archive.Look> items) {}

    private final ArchiveRepository archive;
    private final RestClient client;
    private final boolean enabled;

    public SimilarityController(ArchiveRepository archive,
            @Value("${afterimage.dna.enabled:false}") boolean enabled) {
        this.archive = archive;
        this.enabled = enabled;
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(1)).build());
        factory.setReadTimeout(Duration.ofSeconds(3));
        client = RestClient.builder().baseUrl(System.getenv().getOrDefault("DNA_URL","http://127.0.0.1:8091")).requestFactory(factory).build();
    }

    @GetMapping("/api/looks/{id}/similar")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ResponseEntity<Results> similar(@PathVariable long id) {
        String digest = archive.approvedDigest(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Look was not found"));
        Ranking ranking = rank(id, digest);
        // The offline index may outlive a rights change or image replacement.
        var items = ranking.matches().stream().limit(12)
                .filter(hit -> hit.id() != id && archive.approvedDigest(hit.id())
                        .filter(hash -> hash.equals(hit.sha256())).isPresent())
                .map(Hit::id).distinct().limit(6).map(archive::look).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Results(ranking.version(), items));
    }

    Ranking rank(long id, String digest) {
        if (!enabled) throw unavailable();
        try {
            Ranking ranking = client.get().uri("/similar/{id}?sha256={digest}", id, digest)
                    .retrieve().body(Ranking.class);
            if (ranking == null || ranking.matches() == null) throw unavailable();
            return ranking;
        } catch (HttpClientErrorException.NotFound missing) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Image is not indexed");
        } catch (RestClientException failure) {
            throw unavailable();
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Similarity is unavailable");
    }
}
