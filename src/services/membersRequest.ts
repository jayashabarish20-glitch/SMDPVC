import { getToken } from "../utils/storage";

const API_BASE = "/api";

export function parseApiErrorDetail(body: unknown, status: number): string {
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

export function createApiRequester(authMessage: string) {
  return async function request<T>(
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
        throw new Error(authMessage);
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
      throw new Error(parseApiErrorDetail(body, response.status));
    }

    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };
}

export function createWindowEventChannel(eventName: string) {
  return {
    notify(): void {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(eventName));
      }
    },
    subscribe(listener: () => void): () => void {
      if (typeof window === "undefined") {
        return () => undefined;
      }
      window.addEventListener(eventName, listener);
      return () => window.removeEventListener(eventName, listener);
    },
  };
}
