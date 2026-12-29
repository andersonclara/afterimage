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
    @Test
    @org.springframework.transaction.annotation.Transactional
    void museumPermissionsAreIndependentAndDefaultClosed() throws Exception {
        long id = jdbc.sql("""
                INSERT INTO historical_sources(provider,external_id) VALUES ('test','test-only')
                RETURNING id""").query(Long.class).single();
        String digest = jdbc.sql("SELECT sha256 FROM image_blobs LIMIT 1").query(String.class).single();
        long revision = jdbc.sql("""
                INSERT INTO source_revisions(source_id,api_url,metadata,fingerprint,digest,license_url,
                    policy_url,storage_allowed,embedding_allowed,display_allowed,redistribution_allowed)
                VALUES (?, 'test', '{}', ?, ?, 'test', 'test', true, true, true, true) RETURNING id""")
                .params(id, digest, digest).query(Long.class).single();
        jdbc.sql("""
                INSERT INTO museum_garments(source_id,revision_id,accession,title,citation)
                VALUES (?,?,'test','Test garment','test')""").params(id, revision).update();
        String path = "/api/garments/" + id;
        mvc.perform(get(path)).andExpect(status().isNotFound());
        mvc.perform(get(path + "/image")).andExpect(status().isNotFound());
        jdbc.sql("UPDATE museum_garments SET storage_allowed=true, display_allowed=true WHERE source_id=?")
                .param(id).update();
        mvc.perform(get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.searchable").value(false));
        mvc.perform(get(path + "/image")).andExpect(status().isOk());
        mvc.perform(get(path + "/download")).andExpect(status().isNotFound());
        mvc.perform(get(path + "/similar")).andExpect(status().isNotFound());
        jdbc.sql("UPDATE museum_garments SET redistribution_allowed=true WHERE source_id=?").param(id).update();
        mvc.perform(get(path + "/download")).andExpect(status().isOk());
        jdbc.sql("UPDATE source_revisions SET display_allowed=false WHERE id=?").param(revision).update();
        mvc.perform(get(path + "/image")).andExpect(status().isNotFound());
        mvc.perform(get(path + "/download")).andExpect(status().isNotFound());
    }
    @Test
    @org.springframework.transaction.annotation.Transactional
    void syntheticEditorialIndexIsPagedAndNeverCountsMissingImages() throws Exception {
        long designer = jdbc.sql("INSERT INTO designers(name) VALUES ('Synthetic CI house') RETURNING id")
                .query(Long.class).single();
        for (int year : new int[]{2020,2021,2022}) {
            long id = jdbc.sql("""
                INSERT INTO collections(designer_id,source_key,title,season,year,collection_type,source_url,development_fixture)
                VALUES (?,?, 'CI edition','spring-summer',?,'Synthetic','https://example.invalid',false) RETURNING id""")
                .params(designer,"ci:"+year,year).query(Long.class).single();
            jdbc.sql("INSERT INTO runway_editions(collection_id,fingerprint,fashion_week) VALUES (?,'synthetic','Test week')")
                .param(id).update();
        }
        mvc.perform(get("/api/runway?page=1&size=2").param("house","Synthetic CI house"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.editions.length()").value(1)).andExpect(jsonPath("$.editions[0].year").value(2020));
        mvc.perform(get("/api/trends?group=week")).andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].collections").value(3))
                .andExpect(jsonPath("$.rows[0].analyzed").value(0));
        mvc.perform(get("/api/trends?start=2021&end=2022&season=spring-summer").param("week","Test week"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rows.length()").value(2))
                .andExpect(jsonPath("$.rows[0].name").value("2021"));
        mvc.perform(get("/api/trends?start=2022&end=2021")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/trends?start=1990&end=2020")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/trends?house=absent")).andExpect(jsonPath("$.rows").isEmpty());
        mvc.perform(get("/api/trends?group=invalid")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/runway?size=5000")).andExpect(status().isBadRequest());
    }

    @Test
    void scannerRequiresAnEnabledServiceAndImageMediaType() throws Exception {
        mvc.perform(post("/api/dna/scan").contentType(MediaType.TEXT_PLAIN).content("not an image"))
                .andExpect(status().isUnsupportedMediaType());
        mvc.perform(post("/api/dna/scan").contentType(MediaType.IMAGE_JPEG).content(new byte[] {1}))
                .andExpect(status().isServiceUnavailable());
    }

    @Test
    void analystRejectsForgedScanContext() throws Exception {
        mvc.perform(post("/api/analyst").contentType(MediaType.APPLICATION_JSON)
                .content("{\"question\":\"Explain\",\"study\":\"forged\",\"matches\":\"fake\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("insufficient"))
                .andExpect(jsonPath("$.claims").isEmpty());
    }
}
