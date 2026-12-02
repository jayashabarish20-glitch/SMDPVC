import { AcademicCalendarManager } from './AcademicCalendarManager';
import { CALENDAR_KEYS } from '../../hooks/useKeyedGallery';

export function NurseryAcademicCalendarManager() {
  return (
    <AcademicCalendarManager
      badge="NURSERY AND PRIMARY PAGE"
      title="Nursery and Primary – Academic Calendar"
      description="Upload and manage the academic calendar PDF for the Nursery and Primary page."
      configKey={CALENDAR_KEYS.nursery}
    />
  );
}
