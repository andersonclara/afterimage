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

    @GetMapping("/signals/coverage")
    public Map<String,Object> coverage(@RequestParam String dimension,@RequestParam String label){
        var periods=db.sql("""
            SELECT entry FROM (
              SELECT observations FROM signal_snapshots WHERE signal='runway-photo-share'
              AND instrument=? ORDER BY created_at DESC LIMIT 1
            ) s CROSS JOIN LATERAL jsonb_array_elements(s.observations) entry
            WHERE (entry->>'sample')::int>=30 AND (entry->>'independent')::int>=5
            AND entry->>'value' IS NOT NULL""").param(dimension+"."+label).query(String.class).list();
        return Map.of("eligibleSeasons",periods.size(),"minimumConsecutive",20,"published",false);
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
    record RawRegion(String name,String mask,Double score,List<String> colors,List<Trait> attributes,
        List<SimilarityController.Hit> matches,String space,List<Double> vector) {}
    record Scan(String parser,List<RawRegion> views) {}
    private List<Match> garmentMatches(RawRegion region) {
        if(region.vector()==null || region.vector().size()!=512 || region.space()==null)return List.of();
        String query=region.vector().stream().map(Object::toString).collect(Collectors.joining(","));
        var hits=db.sql("""
            SELECT r.key,r.digest,(SELECT sum(x*y) FROM unnest(r.embedding,string_to_array(:vec,',')::real[]) AS u(x,y)) AS cosine
            FROM active_regions r WHERE r.space=:space AND r.category=:category
            ORDER BY cosine DESC,r.key LIMIT 12""").param("vec",query).param("space",region.space())
            .param("category",region.name()).query((rs,n)->new SimilarityController.Hit(rs.getLong(1),rs.getString(2),rs.getDouble(3))).list();
        if(hits.isEmpty())return List.of();
        var pics=db.sql("SELECT * FROM derivative_inputs WHERE key IN (:ids)")
            .param("ids",hits.stream().map(SimilarityController.Hit::id).toList()).query(Picture.class)
            .list().stream().collect(Collectors.toMap(Picture::key,Function.identity()));
        return hits.stream().filter(h->pics.containsKey(h.id()) && pics.get(h.id()).digest().equals(h.sha256()))
            .map(h->new Match(pics.get(h.id()),h.score())).toList();
    }
    record Report(String parser,List<Region<Match>> views,String study,List<List<Match>> garmentMatches) {}
    record Study(long expires,List<Region<Match>> views) {}
    private final Map<String,Study> studies=new java.util.LinkedHashMap<>();

    private synchronized String remember(List<Region<Match>> views) {
        studies.values().removeIf(v->v.expires()<System.nanoTime());
        if(studies.size()>=32) studies.remove(studies.keySet().iterator().next());
        var id=java.util.UUID.randomUUID().toString();
        var safe=views.stream().map(v->new Region<>(v.name(),null,null,List.of(),v.attributes(),v.matches())).toList();
        studies.put(id,new Study(System.nanoTime()+300_000_000_000L,safe));
        java.util.concurrent.CompletableFuture.delayedExecutor(5,java.util.concurrent.TimeUnit.MINUTES)
            .execute(()->forget(Map.of("study",id)));
        return id;
    }

    @PostMapping("/analyst/clear")
    public synchronized void forget(@RequestBody Map<String,String> input) {
        studies.remove(input.get("study"));
    }

    record Fact(String kind,String text,String source) {}
    private List<Fact> evidence(Map<String,String> input) {
        List<Fact> facts=new java.util.ArrayList<>();
        if(input.containsKey("study")){
            Study study;
            synchronized(this){study=studies.get(input.get("study"));}
            int index=number(input,"view",0,5);
            if(study==null || study.expires()<System.nanoTime() || index>=study.views().size()) return facts;
            var view=study.views().get(index);
            for(var trait:view.attributes()) if("candidate".equals(trait.state()))
                facts.add(new Fact("prediction",view.name()+" / "+trait.dimension()+" candidate "+trait.label(),"#outfit"));
            for(boolean museum:new boolean[]{true,false}){
                view.matches().stream().filter(m->(m.picture().key()<0)==museum).limit(2).forEach(m->{
                    Picture p=m.picture();
                    if(db.sql("SELECT count(*) FROM dna_pictures WHERE key=? AND digest=?")
                        .params(p.key(),p.digest()).query(Long.class).single()!=1) return;
                    facts.add(new Fact("similarity",p.title()+", "+p.creator()+", "+p.dateLabel()+
                        " (record "+p.key()+", cosine "+String.format(java.util.Locale.ROOT,"%.3f",m.score())+")",
                        museum?"/garments/"+(-p.key()):"/looks/"+p.key()));
                });
            }
        } else if(input.containsKey("collection")){
            db.sql("SELECT * FROM edition_index WHERE id=?").param(number(input,"collection",0,Integer.MAX_VALUE))
                .query((rs,i)->new Fact("record",rs.getString("house")+", "+rs.getString("season")+" "+rs.getInt("year")+
                    ", collection "+rs.getLong("id")+
                    (rs.getString("designer")==null?"":", credited designer "+rs.getString("designer"))+
                    (rs.getString("director")==null?"":", director "+rs.getString("director"))+
                    (rs.getString("show_date")!=null?", show date "+rs.getString("show_date"):
                    rs.getString("scheduled")==null?"":", scheduled only "+rs.getString("scheduled")),
                    "/collections/"+rs.getLong("id"))).optional().ifPresent(facts::add);
        } else {
            int year=number(input,"year",0,9999);
            String baselineModel=null;
            for(String suffix:List.of("","2")){
                String label=input.get("label"+suffix),dim=input.get("dimension"+suffix);
                if(label==null || dim==null) continue;
                if(!db.sql("SELECT EXISTS(SELECT 1 FROM current_predictions WHERE dimension=? AND label=? AND confidence='candidate')")
                    .params(dim,label).query(Boolean.class).single()) continue;
                var args=new java.util.HashMap<String,String>();
                args.put("dimension",dim);args.put("label",label);args.put("start",""+year);args.put("end",""+year);
                var scope=new java.util.ArrayList<String>();
                for(String field:List.of("house","designer","week","kind","season")){
                    String value=input.getOrDefault(field+suffix,input.getOrDefault(field,""));
                    if(!value.isBlank()){args.put(field,value);scope.add(value);}
                }
                var result=trends(args);
                if(((List<?>)result.get("models")).size()!=1)continue;
                String model=((List<?>)result.get("models")).getFirst().toString();
                if(baselineModel!=null && !model.equals(baselineModel))return List.of();
                baselineModel=model;
                for(Object raw:(List<?>)result.get("rows")){
                    Trend t=(Trend)raw;
                    if(t.analyzed()==0)continue;
                    facts.add(new Fact("observation",year+" "+String.join(" / ",scope)+" "+dim+" "+label+
                        " matched "+t.matches()+" of "+t.analyzed()+" classified photographs ("+t.eligible()+" eligible)",
                        "/trends?symbol="+dim.toUpperCase(java.util.Locale.ROOT)+"."+label.replace(" ","_").toUpperCase(java.util.Locale.ROOT)));
                }
            }
        }
        return facts;
    }

    private final java.util.concurrent.Semaphore analystSlot=new java.util.concurrent.Semaphore(1);
    @PostMapping("/analyst")
    public ResponseEntity<?> analyst(@RequestBody Map<String,String> input) {
        if(input.size()>24 || input.values().stream().anyMatch(v->v==null||v.length()>320)
            ||input.getOrDefault("question","").isBlank())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if(!analystSlot.tryAcquire())throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            var facts=evidence(input);
            if(facts.isEmpty())return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("status","insufficient","claims",List.of()));
            var response=client.post().uri("/analyst").body(Map.of("question",input.get("question"),
                "private",input.containsKey("study"),"facts",facts)).retrieve().body(Map.class);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
        } catch(HttpClientErrorException e){throw new ResponseStatusException(e.getStatusCode());}
        catch(RestClientException e){throw unavailable();}
        finally {analystSlot.release();}
    }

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
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Report(report.parser(),views,remember(views),report.views().stream().map(this::garmentMatches).toList()));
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
