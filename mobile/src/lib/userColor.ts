/*
 * Color fijo por usuario para los nombres en grupos. Mismo hash que
 * frontend/src/lib/userColor.ts para que cada persona tenga el mismo tono en la
 * web y en el teléfono; la paleta va en hex porque React Native no soporta oklch.
 */
const PALETTE = ["#9b8cff", "#4fcf8e", "#5cc2f2", "#f2b047", "#ff7a6b", "#d37ae6", "#3fc9bd", "#f27aa8"];

export function userColor(seed: string | null | undefined): string {
  if (!seed) return PALETTE[0];
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}
