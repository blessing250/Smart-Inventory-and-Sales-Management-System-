export const PRODUCT_PHOTO_MAX_BYTES = 2 * 1024 * 1024;

const supportedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function imageTypeFromHeader(header: Uint8Array) {
  const matches = (offset: number, values: number[]) => values.every((value, index) => header[offset + index] === value);
  if (matches(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (matches(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (matches(0, [0x52, 0x49, 0x46, 0x46]) && matches(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return undefined;
}

export async function productPhotoError(file: File) {
  if (!file.size) return 'The selected image is empty.';
  if (file.size > PRODUCT_PHOTO_MAX_BYTES) return 'Choose an image no larger than 2 MiB.';
  if (!supportedTypes.has(file.type)) return 'Choose a JPEG, PNG or WebP image.';

  const type = imageTypeFromHeader(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  return type === file.type ? undefined : 'This file does not contain a valid JPEG, PNG or WebP image.';
}
