package afterimage_api.service;

import afterimage_api.model.Designer;
import afterimage_api.repository.DesignerRepository;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class DesignerService {
    private final DesignerRepository designerRepository;
    private final boolean fixtures;

    public DesignerService(DesignerRepository designerRepository,
                           @Value("${afterimage.archive.show-fixtures:false}") boolean fixtures) {
        this.designerRepository = designerRepository;
        this.fixtures = fixtures;
    }

    public List<Designer> getAllDesigners() {
        return fixtures ? designerRepository.findAll() : designerRepository.findPublicDesigners();
    }

    public Designer getDesignerById(Long id) {
        return (fixtures ? designerRepository.findById(id) : designerRepository.findPublicDesignerById(id)).orElse(null);
    }
}
