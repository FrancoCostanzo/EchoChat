import { getServerUrl } from "./serverConfig";

/**
 * Cliente REST. Mismo contrato que frontend/src/lib/api.ts (sobre
 * `{ status, data }`, errores del errorHandler), adaptado a React Native: no
 * hay origin ni proxy, la base es la URL absoluta del servidor elegido.
 */
const API_BASE = "/api";
const REQUEST_TIMEOUT_MS = 10_000;

export type ApiParams = Record<string, string | number | boolean | undefined | null>;

export interface ApiEnvelope<T> {
  status: "success";
  data: T;
  message?: string;
}

export interface ApiMessageEnvelope {
  status: "success";
  message: string;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

/** Archivo local elegido con el picker (galería, cámara o documentos). */
export interface UploadFile {
  uri: string;
  name: string;
  mimeType: string;
  size?: number | null;
  width?: number | null;
  height?: number | null;
}

interface ApiErrorBody {
  message?: string;
  details?: unknown;
}

interface RequestOptions {
  body?: unknown;
  params?: ApiParams;
}

/** `URLSearchParams.set` no está implementado en React Native: se arma a mano. */
function buildQuery(params?: ApiParams): string {
  if (!params) return "";
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

class ApiClient {
  #token: string | null = null;

  setToken(token: string): void {
    this.#token = token;
  }

  clearToken(): void {
    this.#token = null;
  }

  async #request<T>(method: string, path: string, { body, params }: RequestOptions = {}): Promise<T> {
    const url = `${getServerUrl()}${API_BASE}${path}${buildQuery(params)}`;

    const headers: Record<string, string> = { Accept: "application/json" };
    if (this.#token) headers["Authorization"] = `Bearer ${this.#token}`;

    let requestBody: string | undefined;
    if (body) {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body);
    }

    // Sin timeout, un servidor inalcanzable (IP equivocada, firewall) deja la
    // petición colgada minutos sin ningún aviso en pantalla.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(url, { method, headers, body: requestBody, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const error = (await res.json().catch(() => ({ message: res.statusText }))) as ApiErrorBody;
      throw new ApiError(error.message || "Network error", res.status, error.details);
    }

    if (res.status === 204) return null as T;
    return (await res.json()) as T;
  }

  /**
   * Subida multipart de un archivo local (campo `file`, como espera multer en
   * storage.routes.ts). Va por XMLHttpRequest y no por fetch porque fetch en
   * React Native no informa el progreso de subida.
   */
  upload<T>(path: string, file: UploadFile, fields: Record<string, string>, onProgress?: (ratio: number) => void): Promise<T> {
    const form = new FormData();
    // React Native acepta { uri, name, type } como parte de archivo.
    form.append("file", { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    for (const [key, value] of Object.entries(fields)) form.append(key, value);

    return new Promise<T>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${getServerUrl()}${API_BASE}${path}`);
      xhr.setRequestHeader("Accept", "application/json");
      if (this.#token) xhr.setRequestHeader("Authorization", `Bearer ${this.#token}`);
      if (onProgress) {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
        };
      }
      xhr.onload = () => {
        let json: unknown = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          // Respuesta sin JSON: se trata abajo según el status.
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(json as T);
          return;
        }
        const body = (json ?? {}) as ApiErrorBody;
        reject(new ApiError(body.message || "Upload failed", xhr.status, body.details));
      };
      xhr.onerror = () => reject(new ApiError("Network error", 0));
      xhr.ontimeout = () => reject(new ApiError("Upload timed out", 0));
      xhr.send(form);
    });
  }

  get<T>(path: string, params?: ApiParams): Promise<T> {
    return this.#request<T>("GET", path, { params });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.#request<T>("POST", path, { body });
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.#request<T>("PUT", path, { body });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.#request<T>("PATCH", path, { body });
  }

  delete<T>(path: string): Promise<T> {
    return this.#request<T>("DELETE", path);
  }
}

export const api = new ApiClient();
