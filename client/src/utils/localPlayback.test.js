import test from 'node:test'
import assert from 'node:assert/strict'
import { localPlayUrl, parseLocalUrl, episodeToPlay, episodeAfter, resumeAt, episodeWatchedPatch } from './localPlayback.js'

const episodes = [{ season: 1, episode: 1 }, { season: 1, episode: 2 }, { season: 2, episode: 1 }, { season: 0, episode: 1 }]
const seasons = (a, b) => [{ seasonNumber: 1, episodeCount: 2, watched: a }, { seasonNumber: 2, episodeCount: 1, watched: b }]
const saved = (ep, position = 30) => ({ url: localPlayUrl('https://nas.test', 'abc', ep), position, duration: 60 })

test('local links survive a round trip and other links are left alone', () => {
  assert.deepEqual(parseLocalUrl(saved({ season: 2, episode: 1 }).url), { season: 2, episode: 1 })
  assert.deepEqual(parseLocalUrl(saved(null).url), {})
  for (const url of ['https://example.com/watch?play=s1e1', 'https://nas.test/watchlist/?item=a', 'nope', undefined]) assert.equal(parseLocalUrl(url), null)
})

test('a show picks up at the saved episode, then the first unwatched, then the start', () => {
  assert.equal(episodeToPlay({ playback: saved(episodes[2]), seasonProgress: seasons(0, 0) }, episodes), episodes[2])
  assert.equal(episodeToPlay({ seasonProgress: seasons(1, 0) }, episodes), episodes[1])
  assert.equal(episodeToPlay({ seasonProgress: seasons(2, 0) }, episodes), episodes[2])
  assert.equal(episodeToPlay({ seasonProgress: seasons(2, 1) }, episodes), episodes[0])
  assert.equal(episodeToPlay({}, []), null)
  assert.equal(episodeAfter(episodes[1], episodes), episodes[2])
  assert.equal(episodeAfter(episodes[3], episodes), null)
})

test('resumes only the file the time was saved for', () => {
  assert.equal(resumeAt({ playback: saved(episodes[0]) }, episodes[0]), 30)
  assert.equal(resumeAt({ playback: saved(episodes[0]) }, episodes[1]), 0)
  assert.equal(resumeAt({ playback: saved(null) }, null), 30)
  assert.equal(resumeAt({ playback: saved(null, 59) }, null), 0)
  assert.equal(resumeAt({ playback: { url: 'https://example.com', position: 30, duration: 60 } }, null), 0)
})

test('finishing an episode moves progress forward, never back', () => {
  const first = episodeWatchedPatch({ seasonProgress: seasons(0, 0) }, episodes[0])
  assert.deepEqual([first.seasonProgress[0].watched, first.status, first.playback], [1, 'watching', null])
  assert.equal(episodeWatchedPatch({ seasonProgress: seasons(2, 0) }, episodes[0]).seasonProgress[0].watched, 2)
  assert.equal(episodeWatchedPatch({ seasonProgress: seasons(2, 0) }, episodes[2]).status, 'completed')
  assert.equal('seasonProgress' in episodeWatchedPatch({}, episodes[0]), false)
})
