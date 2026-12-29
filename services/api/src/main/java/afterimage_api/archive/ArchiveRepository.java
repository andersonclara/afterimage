package afterimage_api.archive;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import static afterimage_api.archive.Archive.*;

@Repository
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ArchiveRepository {
    private static final String COLLECTION_COLUMNS = """
        c.id collection_id, c.designer_id, d.name designer_name, c.title collection_title,
        c.season, c.year, c.collection_type, c.source_url collection_source, c.development_fixture
        """;
    private static final String COLLECTIONS = " FROM collections c JOIN designers d ON d.id = c.designer_id ";
    private static final String LOOKS = """
        FROM looks l JOIN collections c ON c.id = l.collection_id JOIN designers d ON d.id = c.designer_id
        JOIN image_assets i ON i.id = l.image_asset_id JOIN image_blobs b ON b.sha256 = i.sha256
        WHERE ((i.rights_status = 'approved' AND NOT c.development_fixture)
           OR (i.rights_status = 'development-fixture' AND c.development_fixture AND :fixtures))
        """;
    private static final String LOOK_COLUMNS = COLLECTION_COLUMNS + """
        , l.id, l.title, l.look_number, l.description, i.id image_id, i.source_url image_source,
        i.credit, i.license, i.rights_status, b.width, b.height, i.alt_text
        """;
    private static final String TAGS = """
        FROM look_attributes la JOIN attributes a ON a.id = la.attribute_id
        WHERE la.review_status = 'approved'
        """;

    private final JdbcClient jdbc;
    private final boolean fixtures;

    public ArchiveRepository(JdbcClient jdbc,
            @org.springframework.beans.factory.annotation.Value("${afterimage.archive.show-fixtures:false}") boolean fixtures) {
        this.jdbc = jdbc;
        this.fixtures = fixtures;
    }

    Page<Collection> collections(Long designerId, String season, Integer year, int page, int size) {
        String from = COLLECTIONS + " WHERE (NOT c.development_fixture OR :fixtures)";
        var params = new java.util.HashMap<String, Object>();
        params.put("fixtures", fixtures);
        from += filter(params, "designerId", designerId, "c.designer_id");
        from += filter(params, "season", season, "c.season");
        from += filter(params, "year", year, "c.year");
        return page(COLLECTION_COLUMNS, from, "c.year DESC, c.season, c.id", params, page, size,
                (rs, row) -> collection(rs));
    }

    Collection collection(long id) {
        return jdbc.sql("SELECT " + COLLECTION_COLUMNS + COLLECTIONS
                + " WHERE c.id = :id AND (NOT c.development_fixture OR :fixtures)")
                .param("id", id).param("fixtures", fixtures).query((rs, row) -> collection(rs)).optional()
                .orElseThrow(() -> missing("Collection"));
    }

    Page<Look> looks(String q, Long designerId, Long collectionId, String season, Integer year,
                     String attribute, int page, int size, String sort) {
        String from = " FROM (" + "SELECT " + LOOK_COLUMNS + LOOKS + ") visible WHERE true";
        var params = new java.util.HashMap<String, Object>();
        params.put("fixtures", fixtures);
        from += filter(params, "designerId", designerId, "designer_id");
        from += filter(params, "collectionId", collectionId, "collection_id");
        from += filter(params, "season", season, "season");
        from += filter(params, "year", year, "year");
        if (q != null && !q.isBlank()) {
            params.put("term", q.strip().toLowerCase(Locale.ROOT));
            from += " " + """
                AND (strpos(lower(designer_name), :term) > 0 OR strpos(lower(collection_title), :term) > 0
                 OR strpos(lower(title), :term) > 0 OR EXISTS (SELECT 1
                """ + TAGS + " AND la.look_id = visible.id AND strpos(lower(a.label), :term) > 0))";
        }
        if (attribute != null) {
            params.put("attribute", attribute);
            from += " AND EXISTS (SELECT 1 " + TAGS
                    + " AND la.look_id = visible.id AND concat(a.category, ':', a.slug) = :attribute)";
        }
        String order = switch (sort) {
            case "oldest" -> "year, season, collection_id, look_number NULLS LAST, id";
            case "look-number" -> "collection_id, look_number NULLS LAST, id";
            default -> "year DESC, season, collection_id, look_number NULLS LAST, id";
        };
        Page<Look> result = page("*", from, order, params, page, size, (rs, row) -> look(rs));
        return new Page<>(withTags(result.items()), page, size, result.totalElements(), result.totalPages());
    }

    Look look(long id) {
        List<Look> rows = jdbc.sql("SELECT * FROM (SELECT " + LOOK_COLUMNS + LOOKS + ") visible WHERE id = :id")
                .param("id", id).param("fixtures", fixtures).query((rs, row) -> look(rs)).list();
        if (rows.isEmpty()) {
            throw missing("Look");
        }
        return withTags(rows).getFirst();
    }

    java.util.Optional<String> approvedDigest(long id) {
        return jdbc.sql("SELECT b.sha256 " + LOOKS + " AND l.id = :id")
                .param("fixtures", false).param("id", id).query(String.class).optional();
    }

    ImageContent image(long id) {
        return jdbc.sql("SELECT b.media_type, b.content " + LOOKS + " AND i.id = :id LIMIT 1")
                .param("id", id).param("fixtures", fixtures)
                .query((rs, row) -> new ImageContent(rs.getString(1), rs.getBytes(2))).optional()
                .orElseThrow(() -> missing("Image"));
    }

    private List<Look> withTags(List<Look> looks) {
        if (looks.isEmpty()) {
            return looks;
        }
        var tags = new java.util.HashMap<Long, List<Attribute>>();
        jdbc.sql("SELECT la.look_id, a.category, a.slug, a.label " + TAGS
                + " AND la.look_id IN (:ids) ORDER BY a.category, a.slug")
                .param("ids", looks.stream().map(Look::id).toList())
                .query((rs, row) -> {
                    tags.computeIfAbsent(rs.getLong(1), ignored -> new java.util.ArrayList<>())
                            .add(new Attribute(rs.getString(2), rs.getString(3), rs.getString(4)));
                    return rs.getLong(1);
                }).list();
        return looks.stream().map(l -> new Look(l.id(), l.title(), l.lookNumber(), l.description(),
                l.collection(), l.image(), tags.getOrDefault(l.id(), List.of()))).toList();
    }

    private <T> Page<T> page(String columns, String from, String order, Map<String, Object> params,
                             int page, int size, RowMapper<T> mapper) {
        long total = jdbc.sql("SELECT count(*)" + from).params(params).query(Long.class).single();
        List<T> items = jdbc.sql("SELECT " + columns + from + " ORDER BY " + order + " LIMIT :size OFFSET :offset")
                .params(params).param("size", size).param("offset", (long) page * size).query(mapper).list();
        return new Page<>(items, page, size, total, (total + size - 1) / size);
    }

    private static String filter(Map<String, Object> params, String name, Object value, String column) {
        if (value == null) {
            return "";
        }
        params.put(name, value);
        return " AND " + column + " = :" + name;
    }

    private static Collection collection(ResultSet rs) throws SQLException {
        return new Collection(rs.getLong("collection_id"), rs.getLong("designer_id"), rs.getString("designer_name"),
                rs.getString("collection_title"), rs.getString("season"), rs.getInt("year"),
                rs.getString("collection_type"), rs.getString("collection_source"), rs.getBoolean("development_fixture"));
    }

    private static Look look(ResultSet rs) throws SQLException {
        return new Look(rs.getLong("id"), rs.getString("title"), rs.getObject("look_number", Integer.class),
                rs.getString("description"), collection(rs),
                new Image("/api/images/" + rs.getLong("image_id"), rs.getString("image_source"),
                        rs.getString("credit"), rs.getString("license"), rs.getString("rights_status"),
                        rs.getInt("width"), rs.getInt("height"), rs.getString("alt_text")), List.of());
    }

    private static ResponseStatusException missing(String type) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, type + " was not found");
    }
}
