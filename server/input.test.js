import test from 'node:test'
import assert from 'node:assert/strict'
import { imageExtension, plainFields } from './input.js'

test('a patch keeps only plain fields', () => {
  const body = { title: 'Dune', $set: { profileId: 'x' }, $unset: { title: 1 }, 'playback.position': -5 }
  assert.deepEqual(plainFields(body), { title: 'Dune' })
  assert.deepEqual(plainFields(undefined), {})
})

test('uploads get their extension from the image type, never from the file name', () => {
  assert.equal(imageExtension('image/jpeg'), '.jpg')
  assert.equal(imageExtension('image/svg+xml'), null)
  assert.equal(imageExtension('image/x-anything'), null)
  assert.equal(imageExtension('text/html'), null)
})
