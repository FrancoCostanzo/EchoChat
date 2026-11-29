/**
 * Cliente liviano de Giphy para mobile (equivalente a frontend/src/lib/giphy.ts).
 * Lee la API key de `EXPO_PUBLIC_GIPHY_API_KEY`.
 */
const GIPHY_BASE = "https://api.giphy.com/v1";

export interface GiphyGif {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  width: number | null;
  height: number | null;
}

interface RawRendition {
  url?: string;
  width?: string;
  height?: string;
}

interface RawGif {
  id: string;
  title?: string;
  images?: {
    fixed_height_small?: RawRendition;
    fixed_height?: RawRendition;
    preview_gif?: RawRendition;
    downsized_medium?: RawRendition;
    downsized?: RawRendition;
    original?: RawRendition;
  };
}

export function getGiphyApiKey(): string {
  return (process.env.EXPO_PUBLIC_GIPHY_API_KEY ?? "").trim();
}

export function isGiphyConfigured(): boolean {
  return getGiphyApiKey().length > 0;
}

function mapGif(raw: RawGif): GiphyGif | null {
  const imgs = raw.images ?? {};
  const preview = imgs.fixed_height_small ?? imgs.fixed_height ?? imgs.preview_gif;
  const full = imgs.downsized_medium ?? imgs.downsized ?? imgs.fixed_height ?? imgs.original;
  if (!preview?.url || !full?.url) return null;
  const w = full.width ? Number(full.width) : null;
  const h = full.height ? Number(full.height) : null;
  return {
    id: raw.id,
    title: raw.title ?? "",
    previewUrl: preview.url,
    url: full.url,
    width: Number.isFinite(w) ? w : null,
    height: Number.isFinite(h) ? h : null,
  };
}

async function fetchGiphy(endpoint: string, params: Record<string, string | number>): Promise<GiphyGif[]> {
  const apiKey = getGiphyApiKey();
  if (!apiKey) return [];

  const query = Object.entries({
    api_key: apiKey,
    rating: "pg-13",
    bundle: "messaging_non_clips",
    ...params,
  })
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");

  const res = await fetch(`${GIPHY_BASE}${endpoint}?${query}`);
  if (!res.ok) throw new Error(`Giphy error (${res.status})`);
  const json = (await res.json()) as { data?: RawGif[] };
  return (json.data ?? []).map(mapGif).filter((g): g is GiphyGif => g !== null);
}

export function fetchTrendingGifs(limit = 24, offset = 0): Promise<GiphyGif[]> {
  return fetchGiphy("/gifs/trending", { limit, offset });
}

export function searchGifs(q: string, limit = 24, offset = 0): Promise<GiphyGif[]> {
  return fetchGiphy("/gifs/search", { q: q.trim(), limit, offset });
}
