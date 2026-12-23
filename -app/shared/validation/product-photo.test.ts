import { describe, expect, test } from 'vitest';
import { PRODUCT_PHOTO_MAX_BYTES, productPhotoError } from './product-photo';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe('product photo validation', () => {
  test.each([
    ['jpegs', jpeg, 'image/jpeg'],
    ['pngs', png, 'image/png'],
    ['webp images', webp, 'image/webp'],
  ])('accepts valid %s', async (_name, bytes, type) => {
    expect(await productPhotoError(new File([bytes], 'photo', { type }))).toBeUndefined();
  });

  test('rejects an unsupported image format', async () => {
    expect(await productPhotoError(new File(['gif'], 'photo.gif', { type: 'image/gif' })))
      .toMatch(/JPEG, PNG or WebP/);
  });

  test('rejects a spoofed MIME type', async () => {
    expect(await productPhotoError(new File([new Uint8Array([0, 1, 2])], 'photo.jpg', { type: 'image/jpeg' })))
      .toMatch(/valid JPEG/);
  });

  test('rejects empty and oversized files', async () => {
    expect(await productPhotoError(new File([], 'empty.jpg', { type: 'image/jpeg' }))).toMatch(/empty/);
    expect(await productPhotoError(new File([new Uint8Array(PRODUCT_PHOTO_MAX_BYTES + 1)], 'large.jpg', { type: 'image/jpeg' })))
      .toMatch(/2 MiB/);
  });
});
