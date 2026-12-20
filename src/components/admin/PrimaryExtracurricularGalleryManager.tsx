import { ExtracurricularActivitiesManager } from "./ExtracurricularActivitiesManager";

export function PrimaryExtracurricularGalleryManager() {
  return (
    <ExtracurricularActivitiesManager
      pageScope="primary"
      badge="PRIMARY PAGE"
      title="Primary – Extracurricular Activities"
      description="Create and manage Primary extracurricular activities with custom names, descriptions, cover photos, ordering, visibility status, and independent multi-photo galleries."
      pageLabel="Primary"
    />
  );
}
