import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import type { UploadFile } from "@/lib/api";

/**
 * Pickers de adjuntos (galería, cámara, documentos) normalizados a
 * `UploadFile`. Devuelven [] si el usuario cancela; tiran `PermissionError`
 * si niega el permiso, para que la UI pueda explicarlo.
 */
export class PermissionError extends Error {}

/** Igual que la web: hasta 10 adjuntos por mensaje es razonable para un chat. */
export const MAX_ATTACHMENTS = 10;

function fromAsset(asset: ImagePicker.ImagePickerAsset): UploadFile {
  const isVideo = asset.type === "video";
  const fallbackExt = isVideo ? "mp4" : "jpg";
  return {
    uri: asset.uri,
    name: asset.fileName ?? `${isVideo ? "video" : "foto"}-${Date.now()}.${fallbackExt}`,
    mimeType: asset.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg"),
    size: asset.fileSize ?? null,
    width: asset.width || null,
    height: asset.height || null,
  };
}

export async function pickFromGallery(limit: number): Promise<UploadFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 0.85,
  });
  return result.canceled ? [] : result.assets.map(fromAsset);
}

export async function takePhoto(): Promise<UploadFile[]> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new PermissionError("camera");
  const result = await ImagePicker.launchCameraAsync({ quality: 0.85 });
  return result.canceled ? [] : result.assets.map(fromAsset);
}

export async function pickDocuments(): Promise<UploadFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? "application/octet-stream",
    size: asset.size ?? null,
  }));
}
