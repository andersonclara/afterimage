package afterimage_api.archive;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Year;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import static afterimage_api.archive.Archive.*;

@Component
@Profile("archive-import")
public class ArchiveImport implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(ArchiveImport.class);
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private final JdbcClient jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper json;
    private final Path manifestPath;

    public ArchiveImport(JdbcClient jdbc, TransactionTemplate transaction, ObjectMapper json,
                         @Value("${afterimage.import.manifest}") Path manifestPath) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.json = json;
        this.manifestPath = manifestPath;
    }

    record Manifest(int schemaVersion, boolean developmentFixture, List<Row> looks) {}
    record Row(String key, DesignerInput designer, CollectionInput collection, Integer lookNumber,
               String title, String description, AssetInput image, List<Attribute> attributes) {}
    record DesignerInput(String key, String name, String country, Integer yearFounded) {}
    record CollectionInput(String key, String title, String season, int year, String type, String sourceUrl) {}
    record AssetInput(String file, String sourceUrl, String credit, String license, String altText,
                      String rightsStatus) {}
    record Asset(byte[] bytes, String sha256, String mediaType, int width, int height) {}

    @Override
    public void run(ApplicationArguments args) throws IOException {
        Path path = manifestPath.toRealPath();
        Manifest manifest = json.readValue(path.toFile(), Manifest.class);
        require(manifest.schemaVersion() == 1 && manifest.looks() != null, "Expected manifest schemaVersion 1 and looks");
        int failed = 0;
        Set<String> keys = new HashSet<>();
        for (int index = 0; index < manifest.looks().size(); index++) {
            try {
                Row row = manifest.looks().get(index);
                validate(row, manifest.developmentFixture());
                require(keys.add(row.key()), "Duplicate look key in manifest");
                Asset asset = readAsset(path.getParent(), row.image().file());
                transaction.executeWithoutResult(status -> upsert(row, asset, manifest.developmentFixture()));
            } catch (IllegalArgumentException | IOException error) {
                failed++;
                log.error("Manifest row {} failed: {}", index + 1, error.getMessage());
            } catch (org.springframework.dao.DataAccessException error) {
                failed++;
                log.error("Manifest row {} failed a database operation ({})", index + 1, error.getClass().getSimpleName());
            }
        }
        log.info("Archive import finished: {} succeeded, {} failed", manifest.looks().size() - failed, failed);
        require(failed == 0, "Archive import completed with row errors");
    }

    private void upsert(Row row, Asset asset, boolean fixture) {
        // Serialize imports so replacing approved tags for one look stays atomic across concurrent runs.
        jdbc.sql("SELECT 1 FROM pg_advisory_xact_lock(802714731)").query(Integer.class).single();
        DesignerInput designer = row.designer();
        long designerId = jdbc.sql("""
            INSERT INTO designers(source_key, name, country, year_founded) VALUES (:key,:name,:country,:year)
            ON CONFLICT (source_key) DO UPDATE SET name=excluded.name, country=excluded.country,
                year_founded=excluded.year_founded RETURNING id
            """).param("key", designer.key()).param("name", designer.name().strip()).param("country", designer.country())
                .param("year", designer.yearFounded()).query(Long.class).single();
        CollectionInput collection = row.collection();
        long collectionId = jdbc.sql("""
            INSERT INTO collections(source_key,designer_id,title,season,year,collection_type,source_url,development_fixture)
            VALUES (:key,:designer,:title,:season,:year,:type,:source,:fixture)
            ON CONFLICT(source_key) DO UPDATE SET designer_id=excluded.designer_id, title=excluded.title,
                season=excluded.season, year=excluded.year, collection_type=excluded.collection_type,
                source_url=excluded.source_url, development_fixture=excluded.development_fixture RETURNING id
            """).param("key", collection.key()).param("designer", designerId).param("title", collection.title())
                .param("season", collection.season()).param("year", collection.year()).param("type", collection.type())
                .param("source", collection.sourceUrl()).param("fixture", fixture).query(Long.class).single();
        jdbc.sql("""
            INSERT INTO image_blobs(sha256,width,height,media_type,content)
            VALUES (:hash,:width,:height,:media,:content) ON CONFLICT (sha256) DO NOTHING
            """).param("hash", asset.sha256()).param("width", asset.width()).param("height", asset.height())
                .param("media", asset.mediaType()).param("content", asset.bytes()).update();
        AssetInput image = row.image();
        long imageId = jdbc.sql("""
            INSERT INTO image_assets(sha256,source_url,credit,license,alt_text,rights_status)
            VALUES (:hash,:source,:credit,:license,:alt,:rights)
            ON CONFLICT (sha256,rights_status,source_url,credit,license,alt_text) DO UPDATE SET sha256=excluded.sha256
            RETURNING id
            """).param("hash", asset.sha256()).param("source", image.sourceUrl()).param("credit", image.credit())
                .param("license", image.license()).param("alt", image.altText()).param("rights", image.rightsStatus())
                .query(Long.class).single();
        long lookId = jdbc.sql("""
            INSERT INTO looks(source_key,collection_id,image_asset_id,look_number,title,description)
            VALUES (:key,:collection,:image,:number,:title,:description)
            ON CONFLICT(source_key) DO UPDATE SET collection_id=excluded.collection_id, image_asset_id=excluded.image_asset_id,
                look_number=excluded.look_number, title=excluded.title, description=excluded.description RETURNING id
            """).param("key", row.key()).param("collection", collectionId).param("image", imageId)
                .param("number", row.lookNumber()).param("title", row.title()).param("description", row.description())
                .query(Long.class).single();

        jdbc.sql("DELETE FROM look_attributes WHERE look_id = :look AND provenance = 'human'")
                .param("look", lookId).update();
        for (Attribute attribute : row.attributes()) {
            jdbc.sql("""
                WITH tag AS (
                    INSERT INTO attributes(category,slug,label) VALUES (:category,:slug,:label)
                    ON CONFLICT(category,slug) DO UPDATE SET label=excluded.label RETURNING id
                )
                INSERT INTO look_attributes(look_id,attribute_id,provenance,review_status)
                SELECT :look,id,'human','approved' FROM tag
                ON CONFLICT(look_id,attribute_id) DO UPDATE SET provenance='human',review_status='approved'
                """).param("category", attribute.category()).param("slug", attribute.slug())
                    .param("label", attribute.label()).param("look", lookId).update();
        }
    }

    private static void validate(Row row, boolean fixture) {
        require(row != null && row.designer() != null && row.collection() != null && row.image() != null
                && row.attributes() != null, "Expected designer, collection, image and attributes");
        key(row.key(), fixture);
        key(row.designer().key(), fixture);
        key(row.collection().key(), fixture);
        label(row.designer().name(), "designer name");
        require(row.designer().country() == null || row.designer().country().length() <= 255, "Country exceeds 255 characters");
        Integer founded = row.designer().yearFounded();
        require(founded == null || (founded >= 1800 && founded <= Year.now().getValue()), "Invalid founding year");
        label(row.collection().title(), "collection title");
        label(row.collection().type(), "collection type");
        require(row.collection().season() != null && SEASONS.contains(row.collection().season()), "Invalid season");
        require(row.collection().year() >= 1800 && row.collection().year() <= 2100, "Invalid collection year");
        require(row.lookNumber() == null || row.lookNumber() > 0, "Look number must be positive");
        label(row.title(), "look title");
        label(row.image().file(), "image file");
        label(row.image().credit(), "image credit");
        label(row.image().license(), "image license");
        label(row.image().altText(), "image alt text");
        require((fixture ? "development-fixture" : "approved").equals(row.image().rightsStatus()), "Unexpected rights status");
        source(row.collection().sourceUrl(), fixture);
        source(row.image().sourceUrl(), fixture);
        Set<String> tags = new HashSet<>();
        for (Attribute tag : row.attributes()) {
            require(tag != null && tag.category() != null && CATEGORIES.contains(tag.category()), "Invalid attribute category");
            require(tag.slug() != null && tag.slug().matches("[a-z0-9-]{1,80}"), "Invalid attribute slug");
            label(tag.label(), "attribute label");
            require(tags.add(tag.category() + ":" + tag.slug()), "Duplicate attribute");
        }
    }

    private static void source(String value, boolean fixture) {
        label(value, "source URL");
        URI uri = URI.create(value);
        boolean web = "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
        boolean fixtureSource = fixture && "urn".equals(uri.getScheme()) && value.startsWith("urn:afterimage:fixture:");
        require(web || fixtureSource, "Source must be HTTPS or a fixture provenance URN");
    }

    private static void key(String value, boolean fixture) {
        require(value != null && value.matches("[a-z0-9][a-z0-9._:-]{0,119}")
                && value.startsWith("fixture:") == fixture, "Invalid source key or fixture namespace");
    }

    private static void label(String value, String field) {
        require(value != null && !value.isBlank() && value.length() <= 255, "Invalid " + field);
    }

    private static Asset readAsset(Path root, String file) throws IOException {
        Path path = root.resolve(file).toRealPath();
        require(path.startsWith(root) && Files.isRegularFile(path), "Image must be a regular file inside the manifest directory");
        byte[] bytes;
        try (var stream = Files.newInputStream(path)) {
            bytes = stream.readNBytes(MAX_BYTES + 1);
        }
        require(bytes.length > 0 && bytes.length <= MAX_BYTES, "Image must be between 1 byte and 10 MiB");
        try (var stream = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(stream);
            require(readers.hasNext(), "Invalid image");
            var reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                require(Set.of("png", "jpeg").contains(format), "Only PNG and JPEG assets are supported");
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                require(width > 0 && height > 0 && (long) width * height <= 20_000_000, "Image exceeds pixel limit");
                require(reader.read(0) != null, "Image could not be decoded");
                return new Asset(bytes, sha256(bytes), "image/" + format, width, height);
            } finally {
                reader.dispose();
            }
        }
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new IllegalArgumentException(message);
        }
    }
}

