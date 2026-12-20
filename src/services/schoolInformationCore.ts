export type SchoolInfoSectionKey = "nursery" | "higher-secondary";

export type SchoolInfoCategoryKey = "timings" | "uniform" | "rules";

export const SCHOOL_INFO_SECTIONS: ReadonlyArray<{
  key: SchoolInfoSectionKey;
  label: string;
}> = [
  { key: "nursery", label: "Nursery and Primary" },
  { key: "higher-secondary", label: "Higher Secondary" },
];

export interface SchoolTimingEntry {
  id: string;
  classLabel: string;
  timings: string;
}

export interface SchoolUniformEntry {
  id: string;
  classLabel: string;
  day: string;
  boys: string[];
  girls: string[];
}

export interface SchoolRuleEntry {
  id: string;
  text: string;
}

export interface SchoolInformationData {
  timings: SchoolTimingEntry[];
  timingsNote: string;
  uniforms: SchoolUniformEntry[];
  rules: SchoolRuleEntry[];
}

export interface ContentRecordResponse {
  id: string;
  record_key: string;
  payload: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface SchoolInformationApiDeps {
  request: <T>(
    endpoint: string,
    options?: RequestInit,
    authenticated?: boolean,
  ) => Promise<T>;
}

export const EMPTY_SCHOOL_INFORMATION: SchoolInformationData = {
  timings: [],
  timingsNote: "",
  uniforms: [],
  rules: [],
};

export function getSchoolInfoRecordKey(section: SchoolInfoSectionKey): string {
  return `school-info.${section}`;
}

export function getSchoolInfoSectionLabel(
  section: SchoolInfoSectionKey,
): string {
  return (
    SCHOOL_INFO_SECTIONS.find((entry) => entry.key === section)?.label ??
    section
  );
}

export function createEntryId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function parseSchoolInfoErrorDetail(
  body: unknown,
  status: number,
): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string" && detail) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        return String((first as { msg: unknown }).msg);
      }
    }
  }
  return `Request failed with status ${status}`;
}

function cleanStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function normalizeSchoolInformationPayload(
  payload: unknown,
): SchoolInformationData {
  if (!payload || typeof payload !== "object") {
    return {
      timings: [],
      timingsNote: "",
      uniforms: [],
      rules: [],
    };
  }

  const obj = payload as Record<string, unknown>;

  const timings: SchoolTimingEntry[] = Array.isArray(obj.timings)
    ? obj.timings
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === "object",
        )
        .map((entry, idx) => ({
          id:
            typeof entry.id === "string" && entry.id.trim()
              ? entry.id.trim()
              : `timing-${idx + 1}`,
          classLabel:
            typeof entry.classLabel === "string" ? entry.classLabel.trim() : "",
          timings:
            typeof entry.timings === "string" ? entry.timings.trim() : "",
        }))
        .filter((entry) => entry.classLabel.length > 0 && entry.timings.length > 0)
    : [];

  const timingsNote =
    typeof obj.timingsNote === "string" ? obj.timingsNote.trim() : "";

  const uniforms: SchoolUniformEntry[] = Array.isArray(obj.uniforms)
    ? obj.uniforms
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === "object",
        )
        .map((entry, idx) => ({
          id:
            typeof entry.id === "string" && entry.id.trim()
              ? entry.id.trim()
              : `uniform-${idx + 1}`,
          classLabel:
            typeof entry.classLabel === "string" ? entry.classLabel.trim() : "",
          day: typeof entry.day === "string" ? entry.day.trim() : "",
          boys: cleanStringList(entry.boys),
          girls: cleanStringList(entry.girls),
        }))
        .filter(
          (entry) =>
            entry.classLabel.length > 0 &&
            entry.day.length > 0 &&
            entry.boys.length > 0 &&
            entry.girls.length > 0,
        )
    : [];

  const rules: SchoolRuleEntry[] = Array.isArray(obj.rules)
    ? obj.rules
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === "object",
        )
        .map((entry, idx) => ({
          id:
            typeof entry.id === "string" && entry.id.trim()
              ? entry.id.trim()
              : `rule-${idx + 1}`,
          text: typeof entry.text === "string" ? entry.text.trim() : "",
        }))
        .filter((entry) => entry.text.length > 0)
    : [];

  return {
    timings,
    timingsNote,
    uniforms,
    rules,
  };
}

export function validateTimingInput(
  classLabel: string,
  timings: string,
): { classLabel: string; timings: string } {
  const cleanClass = classLabel.trim();
  const cleanTimings = timings.trim();
  if (!cleanClass) {
    throw new Error("Class name is required.");
  }
  if (!cleanTimings) {
    throw new Error("School timings are required.");
  }
  return { classLabel: cleanClass, timings: cleanTimings };
}

export function parseUniformItemsList(items: string[]): string[] {
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

export function validateUniformInput(input: {
  classLabel: string;
  day: string;
  boys: string[];
  girls: string[];
}): {
  classLabel: string;
  day: string;
  boys: string[];
  girls: string[];
} {
  const cleanClass = input.classLabel.trim();
  const cleanDay = input.day.trim();
  const cleanBoys = parseUniformItemsList(input.boys);
  const cleanGirls = parseUniformItemsList(input.girls);

  if (!cleanClass) {
    throw new Error("Class grouping is required.");
  }
  if (!cleanDay) {
    throw new Error("Day schedule is required.");
  }
  if (cleanBoys.length === 0) {
    throw new Error("At least one Boys' uniform item is required.");
  }
  if (cleanGirls.length === 0) {
    throw new Error("At least one Girls' uniform item is required.");
  }

  return {
    classLabel: cleanClass,
    day: cleanDay,
    boys: cleanBoys,
    girls: cleanGirls,
  };
}

export function validateRuleInput(text: string): string {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error("Rule text is required.");
  }
  return cleanText;
}

export async function fetchPublicSchoolInformationWithDeps(
  deps: SchoolInformationApiDeps,
  section: SchoolInfoSectionKey,
): Promise<SchoolInformationData> {
  const recordKey = getSchoolInfoRecordKey(section);
  const record = await deps.request<ContentRecordResponse | null>(
    `/public/content-records/${encodeURIComponent(recordKey)}`,
    { cache: "no-store" },
    false,
  );
  return record
    ? normalizeSchoolInformationPayload(record.payload)
    : { ...EMPTY_SCHOOL_INFORMATION };
}

export async function fetchAdminSchoolInformationWithDeps(
  deps: SchoolInformationApiDeps,
  section: SchoolInfoSectionKey,
): Promise<SchoolInformationData> {
  const recordKey = getSchoolInfoRecordKey(section);
  const record = await deps.request<ContentRecordResponse | null>(
    `/admin/content-records/${encodeURIComponent(recordKey)}`,
    { cache: "no-store" },
    true,
  );
  return record
    ? normalizeSchoolInformationPayload(record.payload)
    : { ...EMPTY_SCHOOL_INFORMATION };
}

export async function saveSchoolInformationWithDeps(
  deps: SchoolInformationApiDeps,
  section: SchoolInfoSectionKey,
  data: SchoolInformationData,
): Promise<SchoolInformationData> {
  const recordKey = getSchoolInfoRecordKey(section);
  const normalized = normalizeSchoolInformationPayload(data);
  const saved = await deps.request<ContentRecordResponse>(
    `/admin/content-records/${encodeURIComponent(recordKey)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        payload: normalized,
        media: [],
      }),
    },
    true,
  );
  return normalizeSchoolInformationPayload(saved.payload);
}
