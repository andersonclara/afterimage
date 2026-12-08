package afterimage_api.archive;

import java.util.List;
import java.util.Set;

public final class Archive {
    static final Set<String> SEASONS = Set.of("spring-summer", "fall-winter", "resort", "pre-fall", "other");
    static final Set<String> CATEGORIES = Set.of("color", "silhouette", "material", "aesthetic", "detail");

    private Archive() {}

    public record Page<T>(List<T> items, int page, int size, long totalElements, long totalPages) {}
    public record Collection(long id, long designerId, String designerName, String title, String season,
                             int year, String collectionType, String sourceUrl, boolean developmentFixture) {}
    public record Image(String url, String sourceUrl, String credit, String license, String rightsStatus,
                        int width, int height, String altText) {}
    public record Attribute(String category, String slug, String label) {}
    public record Look(long id, String title, Integer lookNumber, String description,
                       Collection collection, Image image, List<Attribute> attributes) {}
    record ImageContent(String mediaType, byte[] content) {}
}

