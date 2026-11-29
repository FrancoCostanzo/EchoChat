import type { MessageBodyFormat } from "@shared/types/message";

/**
 * Misma detección que frontend/src/lib/markdown.ts: si el texto trae sintaxis
 * de formato se manda como `markdown`, así la web lo renderiza igual que el
 * teléfono. (Pendiente: moverlo a un paquete compartido.)
 */
const MARKDOWN_PATTERNS: RegExp[] = [
  /\*\*.+?\*\*/,
  /~~.+?~~/,
  /`[^`\n]+`/,
  /```[\s\S]+?```/,
  /\[[^\]]+\]\([^)]+\)/,
  /^#{1,6}\s/m,
  /(?:^|\s)\*[^*\n]+\*(?:\s|$)/m,
];

export function detectBodyFormat(body: string | null | undefined): MessageBodyFormat {
  if (!body) return "plain";
  return MARKDOWN_PATTERNS.some((pattern) => pattern.test(body)) ? "markdown" : "plain";
}
