import { useEffect, useState } from "react";
import { storageApi } from "@/lib/endpoints";

/**
 * Mismo esquema que frontend/src/lib/useStorageUrl.ts: cada objeto pide su URL
 * firmada una sola vez por sesión y los pedidos simultáneos comparten promesa.
 */
type Variant = "thumbnail";

const cache = new Map<string, string | Promise<string | undefined>>();

const keyOf = (id: string, variant?: Variant) => (variant ? `${id}:${variant}` : id);

export function resolveStorageUrl(id: string, variant?: Variant): Promise<string | undefined> {
  const key = keyOf(id, variant);
  const cached = cache.get(key);
  if (typeof cached === "string") return Promise.resolve(cached);
  if (cached) return cached;
  const promise = storageApi
    .getUrl(id, variant)
    .then((res) => {
      cache.set(key, res.data.url);
      return res.data.url;
    })
    .catch(() => {
      cache.delete(key);
      return undefined;
    });
  cache.set(key, promise);
  return promise;
}

export function useStorageUrl(id: string | null | undefined, variant?: Variant): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    const cached = id ? cache.get(keyOf(id, variant)) : null;
    return typeof cached === "string" ? cached : null;
  });
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void resolveStorageUrl(id, variant).then((u) => {
      if (alive && u) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [id, variant]);
  return url;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 && unit > 0 ? 1 : 0)} ${units[unit]}`;
}
