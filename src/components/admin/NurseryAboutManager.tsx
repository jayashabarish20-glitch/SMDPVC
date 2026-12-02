import { AboutSectionManager } from './AboutSectionManager';

export function NurseryAboutManager() {
  return (
    <AboutSectionManager
      sectionKey="nursery"
      badge="NURSERY AND PRIMARY PAGE"
      title="Nursery and Primary – About"
      description="Upload and manage the photograph and description for the About section of the Nursery and Primary page (persisted in SQLite & Cloudinary)."
    />
  );
}
