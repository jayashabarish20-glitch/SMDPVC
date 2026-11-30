import { KeyedGalleryManager } from './KeyedGalleryManager';
import { GALLERY_KEYS } from '../../hooks/useKeyedGallery';

export function NurseryExtracurricularGalleryManager() {
  return (
    <KeyedGalleryManager
      configKey={GALLERY_KEYS.nurseryExtracurricular}
      badge="NURSERY AND PRIMARY PAGE"
      title="Nursery and Primary – Extracurricular Gallery"
      headerDescription="Upload and manage photographs for the Extracurricular section of the Nursery and Primary page. Add a gallery description that appears below all photographs."
      galleryName="Extracurricular Activities"
      pageName="Nursery and Primary"
      altLabel="Nursery and Primary Extracurricular"
    />
  );
}
