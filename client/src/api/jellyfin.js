import axios from 'axios'

const api = axios.create({ baseURL: '/api/watchlist/jellyfin' })
const data = (r) => r.data

export const getLocal = (itemId) => api.get(`/items/${itemId}`).then(data)
export const startLocal = (itemId, episode) => api.post(`/items/${itemId}/play`, episode ?? {}).then(data)

// Admin only.
export const getStatus = () => api.get('/admin').then(data)
export const saveServer = (server) => api.put('/admin', server).then(data)
export const removeServer = () => api.delete('/admin').then(data)
export const browseFolders = (path) => api.get('/browse', { params: { path } }).then(data)
export const addFolder = (folder) => api.post('/folders', folder).then(data)
export const removeFolder = ({ type, path }) => api.delete('/folders', { params: { type, path } }).then(data)
export const scanLibrary = () => api.post('/scan').then(data)
