// Route locations for opening a library item or a TMDb title in-app; `kind` is 'movie' or 'show'.
// Titles open as a sheet over the current page (see useItemSheet.js).
export const itemRoute = (id) => ({ query: { item: String(id) } })
export const titleRoute = (kind, tmdbId) => ({ query: { preview: `${kind}:${tmdbId}` } })
// A saved link that points back at a title here; the host name can differ (LAN, Tailscale).
export function isItemLink(url) {
  try {
    const u = new URL(url)
    return u.pathname === '/watchlist/' && u.searchParams.has('item')
  } catch {
    return false
  }
}
export const pageSheetRoute = (plugin, page, arg = '') => ({ query: { sheet: [plugin, page, arg].join('/') } })
export const pageRoute = (plugin, page, arg = '') => ({ name: 'plugin-page', params: { plugin, page, arg: String(arg) } })
