import assert from 'node:assert/strict'
import test from 'node:test'
import { searchGlobalItems } from '../src/core/services/globalSearch.ts'

const item = (id, title, description = '') => ({ id, title, description, type: 'Task', path: `/task/${id}` })

test('matches words across names and descriptions without case sensitivity', () => {
  const items = [
    item('a', 'Release checklist', 'Publish the documentation'),
    item('b', 'Release checklist', 'Run the build'),
  ]
  assert.deepEqual(searchGlobalItems(items, '  RELEASE documentation  ').map(result => result.id), ['a'])
})

test('ranks exact and prefix names ahead of description-only matches', () => {
  const items = [
    item('description', 'A reminder', 'Review the release'),
    item('contains', 'Upcoming release'),
    item('prefix', 'Release checklist'),
    item('exact', 'Release'),
  ]
  assert.deepEqual(searchGlobalItems(items, 'release').map(result => result.id), ['exact', 'prefix', 'contains', 'description'])
})

test('returns only the top five results with deterministic ordering', () => {
  const items = Array.from({ length: 8 }, (_, index) => item(String(index), `Release ${index}`)).reverse()
  assert.deepEqual(searchGlobalItems(items, 'release').map(result => result.id), ['0', '1', '2', '3', '4'])
})

test('does not return results for blank or unmatched searches', () => {
  assert.deepEqual(searchGlobalItems([item('a', 'Release')], '   '), [])
  assert.deepEqual(searchGlobalItems([item('a', 'Release')], 'missing'), [])
})
