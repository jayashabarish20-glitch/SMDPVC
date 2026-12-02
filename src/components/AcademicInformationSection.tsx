import { Icon } from './Icon';
import { usePublicApi } from '../hooks/usePublicApi';
import { cloudinaryDownloadUrl, mediaUrl, type MediaRef } from '../utils/mediaUrl';

interface AcademicInfo {
  id: string;
  title: string;
  description: string;
  media?: MediaRef | null;
}

export function AcademicInformationSection() {
  const { data: infos, loading } = usePublicApi<AcademicInfo[]>('/api/public/academic-information', []);

  if (loading) return <div className="text-center py-12 text-school-muted">Loading information...</div>;

  if (infos.length === 0) {
    return null;
  }

  return (
    <section className="py-6 sm:py-16 lg:py-24 bg-white">
      <div className="mx-auto max-w-4xl px-0 sm:px-6 lg:px-16">
        <div className="space-y-4">
          {infos.map((info) => {
            const pdfUrl = mediaUrl(info.media);
            const downloadUrl = cloudinaryDownloadUrl(pdfUrl);
            return (
            <div
              key={info.id}
              className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between p-4 sm:p-5 rounded-lg border border-school-navy/10 bg-school-cream hover:bg-school-cream-alt transition-colors min-w-0 max-w-full"
            >
              <div className="flex items-start sm:items-center gap-3 w-full sm:flex-1 min-w-0">
                <Icon name="book" className="mt-0.5 sm:mt-0 h-5 w-5 text-school-gold flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-school-navy break-words [overflow-wrap:anywhere]">{info.title}</h3>
                  {info.description && (
                    <p className="mt-0.5 text-sm text-school-muted break-words [overflow-wrap:anywhere]">{info.description}</p>
                  )}
                </div>
              </div>

              {pdfUrl && (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto sm:ml-4 sm:flex-shrink-0">
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 sm:flex-none inline-flex min-h-11 sm:min-h-0 items-center justify-center px-4 py-2 rounded-lg bg-school-gold text-school-navy font-semibold text-sm hover:bg-school-gold-hover transition-colors whitespace-nowrap text-center"
                  >
                    View PDF
                  </a>
                  {downloadUrl && (
                    <a
                      href={downloadUrl}
                      rel="noopener noreferrer"
                      className="flex-1 sm:flex-none inline-flex min-h-11 sm:min-h-0 items-center justify-center px-4 py-2 rounded-lg border border-school-navy/15 text-school-navy font-semibold text-sm hover:bg-school-cream-alt transition-colors whitespace-nowrap text-center"
                    >
                      Download
                    </a>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
