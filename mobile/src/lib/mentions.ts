import type { MessageMention } from "@shared/types/message";

/**
 * Copia de la parte de texto plano de frontend/src/lib/mentions.ts (la del
 * plugin remark no aplica en React Native). Mismo criterio de match que el
 * backend: la arroba abre palabra, sin distinguir mayúsculas y con borde de
 * palabra al final. (Pendiente: moverlo a un paquete compartido.)
 */
const ALNUM = /[\p{L}\p{N}]/u;

function isBoundary(char: string | undefined): boolean {
  if (char === undefined) return true;
  return !ALNUM.test(char) && char !== "_";
}

export function readMentions(metadata: Record<string, unknown> | null | undefined): MessageMention[] {
  const raw = (metadata as { mentions?: unknown } | null | undefined)?.mentions;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (m): m is MessageMention =>
      !!m &&
      typeof m === "object" &&
      typeof (m as MessageMention).user_id === "string" &&
      typeof (m as MessageMention).label === "string",
  );
}

export interface TextSegment {
  text: string;
  mention?: MessageMention;
}

export function splitMentions(text: string, mentions: MessageMention[]): TextSegment[] {
  if (!text || mentions.length === 0 || !text.includes("@")) return [{ text }];

  const labels = [...mentions]
    .sort((a, b) => b.label.length - a.label.length)
    .map((m) => ({ mention: m, lower: m.label.toLowerCase() }));

  const segments: TextSegment[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "@") continue;
    if (i > 0 && ALNUM.test(text[i - 1])) continue;

    const found = labels.find(
      (e) =>
        text.substr(i + 1, e.mention.label.length).toLowerCase() === e.lower &&
        isBoundary(text[i + 1 + e.mention.label.length]),
    );
    if (!found) continue;

    const end = i + 1 + found.mention.label.length;
    if (i > from) segments.push({ text: text.slice(from, i) });
    segments.push({ text: text.slice(i, end), mention: found.mention });
    from = end;
    i = end - 1;
  }
  if (from < text.length) segments.push({ text: text.slice(from) });
  return segments.length ? segments : [{ text }];
}
