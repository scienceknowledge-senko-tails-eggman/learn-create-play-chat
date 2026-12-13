// Downloads and practice audio use packaged assets or locally created blobs.
export function localMediaURL(value, base = location.href) {
  const url = new URL(value, base);
  if (!['https:', 'http:', 'blob:'].includes(url.protocol) ||
      url.origin === 'null' || url.origin !== new URL(base).origin) {
    throw new TypeError('Expected a same-origin media URL');
  }
  return url.href;
}
