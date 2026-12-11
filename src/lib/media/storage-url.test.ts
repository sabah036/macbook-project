import { describe, expect, it } from 'vitest';
import { toAppStorageUrl } from '@/lib/media/storage-url';

describe('toAppStorageUrl', () => {
  it('strips the Supabase origin and keeps the query string', () => {
    expect(
      toAppStorageUrl('http://127.0.0.1:54321/storage/v1/object/sign/spec-originals/a.jpg?token=x'),
    ).toBe('/storage/v1/object/sign/spec-originals/a.jpg?token=x');
  });

  it('passes through null and non-storage URLs', () => {
    expect(toAppStorageUrl(null)).toBeNull();
    expect(toAppStorageUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
  });
});
