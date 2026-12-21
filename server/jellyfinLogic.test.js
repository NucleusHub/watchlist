import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeUrl, toLibrary, findMatch, toEpisodes, pathsOverlap, rewritePlaylist, transcodeQuery, segmentParams, HLS_FILE,
} from './jellyfinLogic.js'

const library = toLibrary([
  { Id: 'loki', Type: 'Series', Name: 'Loki', ProductionYear: 2021, ProviderIds: { Tmdb: '84958' } },
  { Id: 'dune21', Type: 'Movie', Name: 'Dune', ProductionYear: 2021, ProviderIds: { Tmdb: '438631' } },
  { Id: 'home', Type: 'Movie', Name: 'Pelíšky', ProductionYear: 1999, ProviderIds: {} },
])

test('matches by TMDb id within the same type', () => {
  assert.equal(findMatch({ type: 'show', title: 'x', tmdbId: 84958 }, library).id, 'loki')
  assert.equal(findMatch({ type: 'movie', title: 'x', tmdbId: 84958 }, library), null)
})

test('falls back to the title only when an id is missing', () => {
  assert.equal(findMatch({ type: 'movie', title: 'pelisky', year: 1999, tmdbId: 5 }, library).id, 'home')
  assert.equal(findMatch({ type: 'movie', title: 'Dune', year: 1984, tmdbId: 841 }, library), null)
  assert.equal(findMatch({ type: 'movie', title: 'Dune', year: 1984, tmdbId: null }, library), null)
  assert.equal(findMatch({ type: 'movie', title: 'Dune', year: null, tmdbId: null }, library).id, 'dune21')
  assert.equal(findMatch({ type: 'movie', title: '!!!', tmdbId: null }, library), null)
})

test('lists playable episodes in order, specials last', () => {
  const ep = (s, e, extra) => ({ Id: `${s}-${e}`, ParentIndexNumber: s, IndexNumber: e, RunTimeTicks: 6e8, LocationType: 'FileSystem', ...extra })
  const out = toEpisodes([ep(0, 1), ep(2, 1), ep(1, 2), ep(1, 1), ep(1, 3, { LocationType: 'Virtual' }), ep(1, undefined)])
  assert.deepEqual(out.map((e) => e.id), ['1-1', '1-2', '2-1', '0-1'])
  assert.equal(out[0].duration, 60)
})

test('spots locations inside each other, not lookalikes', () => {
  assert.equal(pathsOverlap('/media/Shows', '/media/Shows/MCU'), true)
  assert.equal(pathsOverlap('/media/Shows/', '/media/Shows'), true)
  assert.equal(pathsOverlap('/media/Shows', '/media/Shows 2'), false)
  assert.equal(pathsOverlap('D:\\TV', 'D:\\TV\\MCU'), true)
})

test('accepts only plain http(s) server addresses', () => {
  assert.equal(normalizeUrl(' http://nas:8096/ '), 'http://nas:8096')
  assert.equal(normalizeUrl('https://x.test/jellyfin/?a=1'), 'https://x.test/jellyfin')
  for (const bad of ['nas:8096', 'file:///etc', 'http://u:p@nas', '', null]) assert.equal(normalizeUrl(bad), null)
})

test('playlists never carry the API key', () => {
  const out = rewritePlaylist('#EXTM3U\n#EXT-X-MAP:URI="hls1/main/-1.mp4?ApiKey=SECRET"\n#EXTINF:3,\nhls1/main/0.ts?DeviceId=a&ApiKey=SECRET&runtimeTicks=0&actualSegmentLengthTicks=30\n')
  assert.doesNotMatch(out, /SECRET|DeviceId/)
  assert.match(out, /^hls1\/main\/0\.ts\?runtimeTicks=0&actualSegmentLengthTicks=30$/m)
  assert.equal(transcodeQuery('/videos/1/master.m3u8?A=1&ApiKey=SECRET&api_key=SECRET'), 'A=1')
})

test('the proxy lets through only stream files and numeric segment params', () => {
  assert.ok(HLS_FILE.test('hls1/main/12.ts'))
  for (const bad of ['../Items', 'hls1/main/../../x.ts', 'main.m3u8/x', 'hls1/main/a.ts']) assert.equal(HLS_FILE.test(bad), false)
  assert.equal(String(segmentParams({ runtimeTicks: '5', actualSegmentLengthTicks: '1&x=2', videoCodec: 'x' })), 'runtimeTicks=5')
})
