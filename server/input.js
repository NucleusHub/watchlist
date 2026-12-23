// Pure checks on what clients send; no database, so they can be tested alone.

// Operators and dotted paths would let a PATCH body write fields the route strips, such as profileId.
export const plainFields = (body) =>
  Object.fromEntries(Object.entries(body ?? {}).filter(([k]) => !k.startsWith('$') && !k.includes('.')))

// Raster types only: an SVG or HTML file served from /uploads would run script on the app's origin.
const IMAGE_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/bmp': '.bmp',
}

export const imageExtension = (mimetype) => IMAGE_EXTENSIONS[mimetype] ?? null
