import { Runway } from './runway';
import { GarmentArchive, GarmentPage } from './garments';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ArchivePage } from './archive-page';
import { CollectionPage, DesignerPage, LookPage } from './details';
import { AboutPage, HomePage } from './home';
import { ResearchPage } from './research';
import { MissingPage, Shell } from './ui';
import './styles.css';
import './foundation.css';

function LegacyTerminal() {
  const {search, hash} = useLocation();
  return <Navigate replace to={{pathname:'/', search, hash}} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Runway view="trends" fallback={<ResearchPage module="trends" />} />} />
          <Route path="index" element={<Runway view="home" fallback={<HomePage />} />} />
          <Route path="garments" element={<GarmentArchive />} />
          <Route path="garments/:id" element={<GarmentPage />} />
          <Route path="archive" element={<Runway view="archive" fallback={<ArchivePage />} />} />
          <Route path="dna" element={<Runway view="dna" fallback={<ResearchPage key="dna" module="dna" />} />} />
          <Route path="trends" element={<LegacyTerminal />} />
          <Route path="collections/:id" element={<Runway view="edition" fallback={<CollectionPage />} />} />
          <Route path="designers/:id" element={<DesignerPage />} />
          <Route path="looks/:id" element={<LookPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<MissingPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

