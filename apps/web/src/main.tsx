import { GarmentArchive, GarmentPage } from './garments';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ArchivePage } from './archive-page';
import { CollectionPage, DesignerPage, LookPage } from './details';
import { AboutPage, HomePage } from './home';
import { ResearchPage } from './research';
import { MissingPage, Shell } from './ui';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<HomePage />} />
          <Route path="garments" element={<GarmentArchive />} />
          <Route path="garments/:id" element={<GarmentPage />} />
          <Route path="archive" element={<ArchivePage />} />
          <Route path="dna" element={<ResearchPage key="dna" module="dna" />} />
          <Route path="trends" element={<ResearchPage key="trends" module="trends" />} />
          <Route path="collections/:id" element={<CollectionPage />} />
          <Route path="designers/:id" element={<DesignerPage />} />
          <Route path="looks/:id" element={<LookPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<MissingPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

