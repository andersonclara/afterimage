package afterimage_api;

import java.net.URI;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "AFTERIMAGE_TEST_JDBC_URL", matches = "jdbc:postgresql:.+")
@SpringBootTest(properties = {
        "spring.datasource.url=${AFTERIMAGE_TEST_JDBC_URL}",
        "spring.datasource.username=${AFTERIMAGE_TEST_DB_USER:afterimage}",
        "spring.datasource.password=${AFTERIMAGE_TEST_DB_PASSWORD}",
        "spring.main.web-application-type=servlet",
        "afterimage.import.manifest=../../data/manifests/development.json",
        "afterimage.archive.show-fixtures=true",
        "afterimage.authoring.token=integration-test-token"
})
@AutoConfigureMockMvc
@ActiveProfiles({"local-authoring", "archive-import"})
class ArchiveIntegrationTests {
    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    @Test
    void reimportKeepsSearchResultsUnique(@Autowired afterimage_api.archive.ArchiveImport importer)
            throws Exception {
        importer.run(null);
        mvc.perform(get("/api/looks").param("q", "Ink Study"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].image.rightsStatus").value("development-fixture"));
    }

    @Test
    void browseImportedLooksWithIntersectingFiltersAndStablePagination() throws Exception {
        mvc.perform(get("/api/looks").param("q", "studio").param("year", "2024").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.totalPages").value(2)).andExpect(jsonPath("$.items[0].lookNumber").value(1));
        mvc.perform(get("/api/looks").param("q", "studio").param("year", "2024")
                        .param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].lookNumber").value(2));
        mvc.perform(get("/api/looks").param("q", "a-line").param("attribute", "color:ink"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].image.rightsStatus").value("development-fixture"))
                .andExpect(jsonPath("$.items[0].collection.developmentFixture").value(true));
        mvc.perform(get("/api/looks").param("q", "studio").param("attribute", "color:ink").param("year", "2024"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty())
                .andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get("/api/collections").param("season", "spring-summer"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void returnLookAttributionCollectionAndImage() throws Exception {
        long id = jdbc.sql("SELECT id FROM looks WHERE source_key = 'fixture:look-ink'").query(Long.class).single();
        mvc.perform(get("/api/looks/{id}/similar", id)).andExpect(status().isNotFound());
        long image = jdbc.sql("SELECT image_asset_id FROM looks WHERE id=:id").param("id", id).query(Long.class).single();
        long collection = jdbc.sql("SELECT collection_id FROM looks WHERE id=:id").param("id", id).query(Long.class).single();
        mvc.perform(get("/api/looks/{id}", id)).andExpect(status().isOk())
                .andExpect(jsonPath("$.collection.id").value(collection))
                .andExpect(jsonPath("$.image.sourceUrl").value("urn:afterimage:fixture:ink"))
                .andExpect(jsonPath("$.attributes.length()").value(2));
        mvc.perform(get("/api/collections/{id}", collection)).andExpect(status().isOk())
                .andExpect(jsonPath("$.designerName").value("AFTERIMAGE Development Studio"));
        byte[] bytes = mvc.perform(get("/api/images/{id}", image)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG)).andReturn().getResponse().getContentAsByteArray();
        assertThat(bytes).startsWith((byte) 0x89, (byte) 'P', (byte) 'N', (byte) 'G');
    }

    @Test
    void invalidRequestsReturnProblemDetails() throws Exception {
        mvc.perform(get("/api/looks").param("size", "101")).andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        mvc.perform(get("/api/collections").param("season", "winter")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("Season")));
        mvc.perform(get("/api/looks/{id}", Long.MAX_VALUE)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Look was not found"));
        mvc.perform(get("/api/images/{id}", Long.MAX_VALUE)).andExpect(status().isNotFound());
    }

    @Test
    void checkLocalDesignerAuthoringAndExistingReadShape() throws Exception {
        String body = """
                {"name":"Integration test designer","country":"US","yearFounded":2000}
                """;
        mvc.perform(post("/api/designers").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/designers").header("Authorization", "Bearer integration-test-token")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"  \"}"))
                .andExpect(status().isBadRequest());
        var response = mvc.perform(post("/api/designers").header("Authorization", "Bearer integration-test-token")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse();
        String location = response.getHeader("Location");
        assertThat(location).startsWith("/api/designers/");
        mvc.perform(get(URI.create(location))).andExpect(status().isOk())
                .andExpect(jsonPath("$.country").value("US")).andExpect(jsonPath("$.yearFounded").value(2000));
    }
}

