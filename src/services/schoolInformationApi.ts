import { getToken } from "../utils/storage";
import {
  createEntryId,
  EMPTY_SCHOOL_INFORMATION,
  fetchAdminSchoolInformationWithDeps,
  fetchPublicSchoolInformationWithDeps,
  getSchoolInfoRecordKey,
  getSchoolInfoSectionLabel,
  normalizeSchoolInformationPayload,
  parseSchoolInfoErrorDetail,
  parseUniformItemsList,
  saveSchoolInformationWithDeps,
  SCHOOL_INFO_SECTIONS,
  validateRuleInput,
  validateTimingInput,
  validateUniformInput,
  type SchoolInfoCategoryKey,
  type SchoolInformationApiDeps,
  type SchoolInformationData,
  type SchoolInfoSectionKey,
  type SchoolRuleEntry,
  type SchoolTimingEntry,
  type SchoolUniformEntry,
} from "./schoolInformationCore";

export {
  createEntryId,
  EMPTY_SCHOOL_INFORMATION,
  getSchoolInfoRecordKey,
  getSchoolInfoSectionLabel,
  normalizeSchoolInformationPayload,
  parseUniformItemsList,
  SCHOOL_INFO_SECTIONS,
  validateRuleInput,
  validateTimingInput,
  validateUniformInput,
  type SchoolInfoCategoryKey,
  type SchoolInformationData,
  type SchoolInfoSectionKey,
  type SchoolRuleEntry,
  type SchoolTimingEntry,
  type SchoolUniformEntry,
};

const API_BASE = "/api";
const SCHOOL_INFO_UPDATED_EVENT = "smdpvc:school-information-updated";

export function notifySchoolInformationUpdated(
  section: SchoolInfoSectionKey,
): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(SCHOOL_INFO_UPDATED_EVENT, { detail: { section } }),
    );
  }
}

export function subscribeSchoolInformationUpdated(
  listener: (section?: SchoolInfoSectionKey) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<{ section?: SchoolInfoSectionKey }>;
    listener(customEvent.detail?.section);
  };
  window.addEventListener(SCHOOL_INFO_UPDATED_EVENT, handler);
  return () => window.removeEventListener(SCHOOL_INFO_UPDATED_EVENT, handler);
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  authenticated = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (authenticated) {
    const token = getToken();
    if (!token) {
      throw new Error("Please log in again to manage School Information.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseSchoolInfoErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: SchoolInformationApiDeps = {
  request,
};

export async function fetchPublicSchoolInformation(
  section: SchoolInfoSectionKey,
): Promise<SchoolInformationData> {
  return fetchPublicSchoolInformationWithDeps(deps, section);
}

export async function fetchAdminSchoolInformation(
  section: SchoolInfoSectionKey,
): Promise<SchoolInformationData> {
  return fetchAdminSchoolInformationWithDeps(deps, section);
}

export async function saveSchoolInformation(
  section: SchoolInfoSectionKey,
  data: SchoolInformationData,
): Promise<SchoolInformationData> {
  const saved = await saveSchoolInformationWithDeps(deps, section, data);
  notifySchoolInformationUpdated(section);
  return saved;
}
