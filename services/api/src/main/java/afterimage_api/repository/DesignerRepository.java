package afterimage_api.repository;

import afterimage_api.model.Designer;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DesignerRepository extends JpaRepository<Designer, Long> {
    String PUBLIC_DESIGNERS = "SELECT * FROM designers WHERE (source_key IS NULL OR source_key NOT LIKE 'fixture:%')";

    @Query(value = PUBLIC_DESIGNERS, nativeQuery = true)
    List<Designer> findPublicDesigners();

    @Query(value = PUBLIC_DESIGNERS + " AND id = :id", nativeQuery = true)
    Optional<Designer> findPublicDesignerById(@Param("id") Long id);
}
