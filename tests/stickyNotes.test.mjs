import assert from 'node:assert/strict'
import test from 'node:test'
import { newStickyNote, nextReminderDate, noteText } from '../src/modules/sticky_notes/domain/stickyNote.ts'
import { iconifySvgUrl } from '../src/modules/sticky_notes/data/iconifyUrl.ts'

test('Iconify SVG requests use separate icon set and name path segments', () => {
  assert.equal(iconifySvgUrl('material-symbols:project'), 'https://api.iconify.design/material-symbols/project.svg')
  assert.equal(iconifySvgUrl('mdi:home'), 'https://api.iconify.design/mdi/home.svg')
  assert.throws(() => iconifySvgUrl('mdi:../home'), /Invalid icon name/)
})

test('new sticky notes have independent IDs and searchable checklist content', () => {
  const first = newStickyNote([{ id: 'item', text: 'Buy coffee', checked: false }])
  const second = newStickyNote()
  assert.notEqual(first.id, second.id)
  assert.match(noteText(first), /Buy coffee/)
  assert.equal(first.deletedAt, null)
  assert.equal(first.revision, 0)
})

test('monthly reminders retain the original day after a short month', () => {
  const january = new Date(2026, 0, 31, 9)
  const february = new Date(nextReminderDate(january.toISOString(), 'monthly', january, 31))
  assert.equal(february.getMonth(), 1)
  assert.equal(february.getDate(), 28)
  const march = new Date(nextReminderDate(february.toISOString(), 'monthly', february, 31))
  assert.equal(march.getMonth(), 2)
  assert.equal(march.getDate(), 31)
  assert.equal(march.getHours(), 9)
})

test('recurring reminders skip missed occurrences and preserve local time', () => {
  const start = new Date(2026, 0, 1, 10, 30)
  const now = new Date(2026, 0, 20, 12)
  const next = new Date(nextReminderDate(start.toISOString(), 'weekly', now))
  assert.ok(next > now)
  assert.equal(next.getDay(), start.getDay())
  assert.equal(next.getHours(), 10)
  assert.equal(next.getMinutes(), 30)
})

test('invalid reminder dates are rejected', () => {
  assert.throws(() => nextReminderDate('invalid', 'daily'), /Invalid reminder date/)
})
