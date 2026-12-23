import { ref } from 'vue'

// Titles open as a sheet over the page they were opened from, on any route: `?item=<id>`, `?preview=movie:603` for one
// that isn't added, `?sheet=<plugin>/<page>/<arg>` for a plugin's page.
const isSheet = (query) => !!(query.item || query.preview || query.sheet)

// Bumped whenever the sheet changes or deletes a title, so the page behind can reload.
export const itemsVersion = ref(0)
export const itemsChanged = () => itemsVersion.value++

export function closeSheet(router) {
  const route = router.currentRoute.value
  const { item, preview, sheet, ...query } = route.query
  const back = window.history.state?.back
  const prev = back ? router.resolve(back) : null
  // Opened from this same page: going back closes it and keeps history tidy; a direct link just drops the query.
  if (prev && prev.path === route.path && !isSheet(prev.query)) router.back()
  else router.replace({ path: route.path, query })
}
