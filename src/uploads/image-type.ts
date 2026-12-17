export type ImageExtension = 'jpg' | 'png' | 'gif' | 'webp';

export const IMAGE_MIME_TYPES: Record<ImageExtension, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
};

export interface DetectedImage {
  extension: ImageExtension;
  mimeType: string;
}

const ascii = (text: string): number[] =>
  Array.from(text, (char) => char.charCodeAt(0));

const startsWith = (buffer: Buffer, bytes: number[], offset = 0): boolean =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, index) => buffer[offset + index] === byte);

const detected = (extension: ImageExtension): DetectedImage => ({
  extension,
  mimeType: IMAGE_MIME_TYPES[extension],
});

// Mira los primeros bytes del archivo (la "firma"), no el nombre ni el tipo que
// declara el cliente. El SVG es texto y no tiene firma: queda afuera a propósito,
// porque puede llevar scripts.
export function detectImage(buffer: Buffer): DetectedImage | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return detected('jpg');
  }
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return detected('png');
  }
  if (
    startsWith(buffer, ascii('GIF87a')) ||
    startsWith(buffer, ascii('GIF89a'))
  ) {
    return detected('gif');
  }
  // WebP es un contenedor RIFF. Un WAV o un AVI también empiezan con RIFF,
  // por eso se mira además la marca "WEBP" en la posición 8.
  if (
    startsWith(buffer, ascii('RIFF')) &&
    startsWith(buffer, ascii('WEBP'), 8)
  ) {
    return detected('webp');
  }
  return null;
}