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
        client = RestClient.builder().baseUrl(System.getenv().getOrDefault("DNA_URL","http://127.0.0.1:8091")).requestFactory(factory).build();
    }

    record Edition(long id, String house, String title, String season, int year, String kind,
                   String source, String designer, String director, String week, String city,
                   String showDate, String scheduled, String calendar, String added, long looks, String cover, String coverLicense, String coverCredit) {}
    record Picture(long key, String digest, String title, String image, String credit, String creator,
                   String dateLabel, Integer firstYear, Integer lastYear, Long collectionId, String source,
                   String license) {}
    record Observation(long key, String dimension, String label, String model) {}
    record Catalog(List<Edition> editions, List<Picture> pictures, List<Observation> candidates,
        long total, long covered, long pictureCount, long runwayCount, long filtered,
        Map<String,List<String>> facets) {}
    record Match(Picture picture, double score) {}
    record RankRequest(List<Long> allowed, int limit, Long key, String digest, byte[] content) {}
    record Trend(String name, long collections, long eligible, long analyzed, long matches) {}

    private static final List<String> FIELDS = List.of("house","designer","director","week","season","year","kind","period");
    private static final String EDITIONS = """
        SELECT e.*,pic.image AS cover,pic.license AS cover_license,pic.credit AS cover_credit, (SELECT count(*) FROM looks l JOIN runway_access a ON a.id=l.id
        WHERE l.collection_id=e.id) AS looks FROM edition_index e
        LEFT JOIN LATERAL (SELECT image,credit,license FROM dna_pictures
          WHERE collection_id=e.id ORDER BY key LIMIT 1) pic ON true
        """;

    private static int number(Map<String,String> input, String key, int fallback, int max) {
        try {
            int n = Integer.parseInt(input.getOrDefault(key, Integer.toString(fallback)));
            if (n >= 0 && n <= max) return n;
        } catch (NumberFormatException ignored) {}
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + key);
    }

    @GetMapping("/runway")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public ResponseEntity<Catalog> runway(@RequestParam Map<String,String> input) {
        int size = Math.max(1, number(input,"size",20,50));
        int page = number(input,"page",0,100000);
        int picturePage = number(input,"picturePage",0,100000);
        var params = new java.util.HashMap<String,Object>();
        var facets = new java.util.LinkedHashMap<String,List<String>>();
        String where = " WHERE true";
        for (String key : FIELDS) {
            facets.put(key,db.sql("SELECT DISTINCT "+key+"::text AS value FROM edition_index WHERE "
                    +key+" IS NOT NULL ORDER BY value LIMIT 250").query(String.class).list());
            if (!input.getOrDefault(key,"").isBlank()) {
                where += " AND e."+key+"::text=:"+key;
                params.put(key,input.get(key));
            }
        }
        if (input.containsKey("q")) {
            where += " AND strpos(lower(concat_ws(' ',e.house,e.title,e.designer,e.director,e.city,e.week,e.kind,e.year)),lower(:q))>0";
            params.put("q",input.get("q").trim());
        }
        if ("yes".equals(input.get("photos"))) {
            where += " AND EXISTS (SELECT 1 FROM dna_pictures fp WHERE fp.collection_id=e.id)";
        }
        int edition = number(input,"edition",0,Integer.MAX_VALUE);
        if (edition > 0) {
            where += " AND (e.id=:id OR e.house=(SELECT house FROM edition_index WHERE id=:id) OR "
                +"(e.year,e.season)=(SELECT year,season FROM edition_index WHERE id=:id))";
            params.put("id",edition);
        }
        long filtered = db.sql("SELECT count(*) FROM edition_index e"+where).params(params).query(Long.class).single();
        String order = " ORDER BY " + (edition>0 ? "(e.id=:id) DESC," : "")
                + ("recent".equals(input.get("order")) ? "e.added DESC," : "")
                + " e.year DESC,coalesce(e.show_date,e.scheduled) DESC NULLS LAST,e.id";
        var editions = db.sql(EDITIONS+where+order+" LIMIT :limit OFFSET :offset")
                .params(params).param("limit",size).param("offset",page*size).query(Edition.class).list();
        long key;
        try {key=Long.parseLong(input.getOrDefault("key","0"));}
        catch (NumberFormatException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST); }
        String filter = edition>0 ? " WHERE collection_id="+edition : "";
        if (edition==0 && "yes".equals(input.get("photos"))) {
            filter = editions.isEmpty() ? " WHERE false" : " WHERE collection_id IN (" + editions.stream().map(e -> Long.toString(e.id()))
                .collect(Collectors.joining(",", "", "")) + ")";
        }
        var pictures = db.sql("SELECT * FROM dna_pictures"+filter+
                " ORDER BY (key=?) DESC,(key>0) DESC,key LIMIT 24 OFFSET ?")
                .params(key,picturePage*24).query(Picture.class).list();
        List<Observation> candidates = pictures.isEmpty()? List.of() : db.sql("""
            SELECT key,dimension,label,model FROM current_predictions WHERE confidence='candidate' AND key IN (:ids)
            """).param("ids",pictures.stream().map(Picture::key).toList()).query(Observation.class).list();
        var counts = db.sql("""
            SELECT (SELECT count(*) FROM edition_index),
            (SELECT count(DISTINCT collection_id) FROM dna_pictures),
            (SELECT count(*) FROM dna_pictures WHERE key>0)
            """).query((rs,n)->new long[]{rs.getLong(1),rs.getLong(2),rs.getLong(3)}).single();
        long picturesTotal=db.sql("SELECT count(*) FROM dna_pictures"+filter).query(Long.class).single();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                new Catalog(editions,pictures,candidates,counts[0],counts[1],picturesTotal,counts[2],filtered,facets));
    }

    @GetMapping("/trends")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> trends(@RequestParam Map<String,String> input) {
        String group=input.getOrDefault("group","year");
        if (!FIELDS.contains(group)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        int id=number(input,"edition",0,Integer.MAX_VALUE);
        int offset=number(input,"page",0,10000)*30;
        String dimension=input.getOrDefault("dimension","color");
        String label=input.getOrDefault("label","");
        String from = " FROM edition_index e LEFT JOIN dna_pictures p ON p.collection_id=e.id "
            +"LEFT JOIN current_predictions a ON a.key=p.key AND a.dimension=:dim "
            +"WHERE (:id=0 OR e.id=:id)";
        var params=new java.util.HashMap<String,Object>(Map.of("id",id,"dim",dimension,"label",label));
        if (input.containsKey("start") || input.containsKey("end")) {
            int start=number(input,"start",0,9999), end=number(input,"end",9999,9999);
            if (start>end || end-start>=30) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            from+=" AND e.year BETWEEN :start AND :end";
            params.put("start",start);
            params.put("end",end);
        }
        for (String field : List.of("house","designer","week","season","kind")) {
            String value=input.getOrDefault(field,"");
            if (!value.isBlank()) {
                from+=" AND e."+field+"::text=:"+field;
                params.put(field,value);
            }
        }
        String heading="coalesce(e."+group+"::text,'Unrecorded')";
        String select="SELECT "+heading+" AS name,count(DISTINCT e.id) AS collections,count(p.key) AS eligible,"
            +"count(a.key) FILTER(WHERE a.confidence='candidate') AS analyzed,"
            +"count(a.key) FILTER(WHERE a.confidence='candidate' AND a.label=:label) AS matches";
        String union="true".equals(input.get("history")) && id==0 ?
            " UNION ALL SELECT 'Museum reference',0,count(p.key),count(a.key) FILTER(WHERE a.confidence='candidate'),"
            +"count(a.key) FILTER(WHERE a.confidence='candidate' AND a.label=:label) FROM dna_pictures p "
            +"LEFT JOIN current_predictions a ON a.key=p.key AND a.dimension=:dim WHERE p.key<0" : "";
        var models=db.sql("SELECT DISTINCT a.model"+from+" AND a.model IS NOT NULL ORDER BY 1 LIMIT 2")
            .params(params).query(String.class).list();
        var rows=db.sql(select+from+" GROUP BY 1"+union+" ORDER BY 1 LIMIT 31 OFFSET "+offset)
            .params(params).query(Trend.class).list();
        var labels=db.sql("SELECT DISTINCT label FROM current_predictions WHERE confidence='candidate' AND dimension=? ORDER BY label LIMIT 100")
            .param(dimension).query(String.class).list();
        List<Picture> photos=List.of();
        if (input.containsKey("row")) {
            boolean history="Museum reference".equals(input.get("row"));
            String sql=history ? "SELECT p.* FROM dna_pictures p JOIN current_predictions a ON a.key=p.key "
                +"WHERE p.key<0 AND a.dimension=:dim AND :id=0 AND :row='Museum reference'" :
                "SELECT p.*"+from+" AND "+heading+"=:row";
            photos=db.sql(sql+" AND a.confidence='candidate' AND a.label=:label ORDER BY p.key LIMIT 24")
                .params(params).param("row",input.get("row")).query(Picture.class).list();
        }
        return Map.of("rows",rows.stream().limit(30).toList(),"more",rows.size()>30,"labels",labels,"pictures",photos,"models",models);
    }

    @GetMapping("/dna/{key}")
    public ResponseEntity<List<Match>> compare(@PathVariable long key,@RequestParam Map<String,String> input) {
        Picture query=db.sql("SELECT * FROM dna_pictures WHERE key=?").param(key)
            .query(Picture.class).optional().orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
        return search(query,null,input);
    }

    private final java.util.concurrent.Semaphore uploads = new java.util.concurrent.Semaphore(1);
    private final java.util.ArrayDeque<Long> recent = new java.util.ArrayDeque<>();
    private synchronized void throttle() {
        long now = System.nanoTime();
        while (!recent.isEmpty() && now-recent.peekFirst() > 60_000_000_000L) recent.removeFirst();
        if (recent.size()>=12) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        recent.add(now);
    }

    record Trait(String dimension,String label,String state) {}
    record Region<T>(String name,String mask,Double score,List<String> colors,List<Trait> attributes,List<T> matches) {}
    record Scan(String parser,List<Region<SimilarityController.Hit>> views) {}
    record Report(String parser,List<Region<Match>> views) {}

    @PostMapping(value="/dna/scan",consumes={"image/jpeg","image/png"})
    public ResponseEntity<Report> scan(HttpServletRequest request) throws IOException {
        if (!enabled) throw unavailable();
        throttle();
        if (!uploads.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            var body=request.getInputStream().readNBytes(4_000_001);
            if(body.length>4_000_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            if(body.length==0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            var report=client.post().uri("/scan").contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(body).retrieve().body(Scan.class);
            if(report==null || report.views()==null || report.views().size()>6) throw unavailable();
            var ids=report.views().stream().flatMap(v->v.matches().stream().limit(12))
                .map(SimilarityController.Hit::id).collect(Collectors.toSet());
            Map<Long,Picture> live=ids.isEmpty()?Map.of():db.sql("SELECT * FROM dna_pictures WHERE key IN (:ids)")
                .param("ids",ids).query(Picture.class).list().stream().collect(Collectors.toMap(Picture::key,Function.identity()));
            var views=report.views().stream().map(v->new Region<>(v.name(),v.mask(),v.score(),v.colors(),v.attributes(),
                v.matches().stream().limit(12).filter(h->live.containsKey(h.id()) && live.get(h.id()).digest().equals(h.sha256()))
                    .map(h->new Match(live.get(h.id()),h.score())).toList())).toList();
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Report(report.parser(),views));
        } catch (HttpClientErrorException error) {
            throw new ResponseStatusException(error.getStatusCode());
        } catch (RestClientException error) { throw unavailable(); }
        finally { uploads.release(); }
    }

    @PostMapping(value="/dna",consumes={"image/jpeg","image/png"})
    public ResponseEntity<List<Match>> upload(HttpServletRequest request,@RequestParam Map<String,String> input) throws IOException {
        throttle();
        if (!uploads.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            byte[] bytes=request.getInputStream().readNBytes(4_000_001);
            if (bytes.length>4_000_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            if (bytes.length==0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            return search(null,bytes,input);
        } finally { uploads.release(); }
    }

    private ResponseEntity<List<Match>> search(Picture query,byte[] bytes,Map<String,String> input) {
        if (!enabled) throw unavailable();
        int limit=Math.max(1,number(input,"limit",24,32));
        String sql="SELECT key FROM dna_pictures p WHERE true";
        var params=new java.util.HashMap<String,Object>();
        if (query!=null) {
            sql+=" AND key<>:key";
            params.put("key",query.key());
            if (!input.getOrDefault("lens","").isBlank()) {
                sql+=" AND EXISTS (SELECT 1 FROM current_predictions a JOIN current_predictions b"
                    +" USING(dimension,label,model) WHERE a.key=p.key AND b.key=:key AND a.dimension=:lens"
                    +" AND a.confidence='candidate' AND b.confidence='candidate')";
                params.put("lens",input.get("lens"));
            }
        }
        switch (input.getOrDefault("scope","All")) {
            case "Runway" -> sql+=" AND key>0";
            case "Historical" -> sql+=" AND key<0";
            case "Other collection" -> {
                if(query==null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                sql+=" AND collection_id IS NOT NULL AND collection_id<>:other";
                params.put("other",query.collectionId()==null?0:query.collectionId());
            }
            case "Other credited creator" -> {
                if(query==null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                sql+=" AND creator IS NOT NULL AND creator<>:other";
                params.put("other",query.creator()==null?"":query.creator());
            }
            case "All" -> {}
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        if(!input.getOrDefault("credit","").isBlank()){
            sql+=" AND coalesce(creator,'The Met \u00b7 Costume Institute')=:creator";
            params.put("creator",input.get("credit"));
        }
        if(!input.getOrDefault("decade","").isBlank()){
            sql+=" AND first_year<=:year+9 AND last_year>=:year";
            params.put("year",number(input,"decade",0,2100));
        }
        var ids=db.sql(sql+" LIMIT 100001").params(params).query(Long.class).list();
        if(ids.size()>100000) throw unavailable();
        if(ids.isEmpty()) return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(List.of());
        try {
            var ranking=client.post().uri("/rank").body(new RankRequest(ids,limit,
                query==null?null:query.key(),query==null?null:query.digest(),bytes))
                .retrieve().body(SimilarityController.Ranking.class);
            if(ranking==null || ranking.matches()==null) throw unavailable();
            var selected=ranking.matches().stream().limit(limit).map(SimilarityController.Hit::id)
                .filter(ids::contains).collect(Collectors.toSet());
            if(query!=null) selected.add(query.key());
            if(selected.isEmpty()) return ResponseEntity.ok().body(List.of());
            var current=db.sql("SELECT * FROM dna_pictures WHERE key IN (:ids)").param("ids",selected)
                .query(Picture.class).list().stream().collect(Collectors.toMap(Picture::key,Function.identity()));
            if(query!=null && !query.equals(current.remove(query.key()))) throw unavailable();
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ranking.matches().stream()
                .limit(limit).filter(hit->current.containsKey(hit.id()) && current.get(hit.id()).digest().equals(hit.sha256()))
                .map(hit->new Match(current.get(hit.id()),hit.score())).toList());
        } catch (HttpClientErrorException error) {
            throw new ResponseStatusException(error.getStatusCode());
        } catch (RestClientException error) { throw unavailable(); }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Visual search unavailable");
    }
}
