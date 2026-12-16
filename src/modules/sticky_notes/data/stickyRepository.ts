import { z } from 'zod'
import { stickyDb } from './stickyDatabase'
import { nextReminderDate, type StickyNote, type StickyVersion } from '../domain/stickyNote'
import { decodeAttachment, encodeAttachment, encodedAttachmentSchema, MAX_NOTE_MEDIA_BYTES, validateAttachment } from './stickyMedia'
import { createProtectedPayload, openPayload, restoreProtectedPayload } from './stickyCrypto'
import type { StickyAttachment, StickySavedView, StickyTemplate } from '../domain/stickyNote'
import { sanitizeIconSvg } from '../../../core/components/sanitizeIconSvg'
import { assertStorageIdentity, useStorageState } from '../../../core/persistence/runtime'

const itemSchema = z.object({ id: z.string().min(1), text: z.string(), checked: z.boolean() })
export const stickyNoteSchema = z.object({
  id: z.string().min(1), title: z.string(), text: z.string(), items: z.array(itemSchema).nullable(),
  labels: z.array(z.string()), color: z.enum(['default', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'pink']),
  pinned: z.boolean(), favorite: z.boolean(), archived: z.boolean(), deletedAt: z.iso.datetime().nullable(),
  reminder: z.object({ dueAt: z.iso.datetime(), repeat: z.enum(['none', 'daily', 'weekly', 'monthly']), notifiedAt: z.iso.datetime().nullable(), anchorDay: z.number().int().min(1).max(31).optional(), snoozedUntil: z.iso.datetime().nullable().optional() }).nullable(),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), revision: z.number().int().nonnegative(), order: z.number().finite(),
  icon: z.object({ name: z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/), svg: z.string().max(100000).transform(sanitizeIconSvg) }).nullable().optional(),
  links: z.array(z.object({ kind: z.enum(['sticky', 'task', 'note']), id: z.string().min(1), title: z.string() })).optional(),
  sealed: z.object({ version: z.literal(1), salt: z.string().max(64), iv: z.string().max(64), ciphertext: z.string().max(60 * 1024 * 1024) }).nullable().optional(),
})
export const templateSchema = z.object({ id: z.string().min(1), name: z.string().min(1), text: z.string(), items: z.array(itemSchema).nullable(), icon: stickyNoteSchema.shape.icon })
const viewSchema = z.object({ id: z.string().min(1), name: z.string().min(1), query: z.string() })
const versionSchema = z.object({
  id: z.string().min(1), noteId: z.string().min(1), savedAt: z.iso.datetime(),
  title: z.string(), text: z.string(), items: z.array(itemSchema).nullable(),
})

export class StickyConflictError extends Error {
  constructor() {
    super('This note changed in another tab. Copy your changes before reopening it.')
  }
}

export async function createSticky(note: StickyNote): Promise<void> {
  if (note.sealed) throw new Error('Unlock a protected note before duplicating it.')
  await stickyDb.notes.add(stickyNoteSchema.parse(note))
}

export async function saveSticky(note: StickyNote): Promise<StickyNote> {
  return stickyDb.transaction('rw', stickyDb.notes, stickyDb.versions, async (stickyDb) => {
    const current = await stickyDb.notes.get(note.id)
    if (!current || current.revision !== note.revision) throw new StickyConflictError()
    if (current.sealed || note.sealed) throw new Error('Use the protected editor to save this note.')
    if (current.title !== note.title || current.text !== note.text || JSON.stringify(current.items) !== JSON.stringify(note.items)) {
      await stickyDb.versions.add({
        id: crypto.randomUUID(), noteId: current.id, savedAt: new Date().toISOString(),
        title: current.title, text: current.text, items: current.items,
      })
    }
    const reminder = note.reminder && current.reminder &&
      note.reminder.dueAt === current.reminder.dueAt && note.reminder.repeat === current.reminder.repeat &&
      note.reminder.snoozedUntil === current.reminder.snoozedUntil
      ? { ...note.reminder, notifiedAt: current.reminder.notifiedAt }
      : note.reminder
    const updated = stickyNoteSchema.parse({ ...note, reminder, revision: note.revision + 1, updatedAt: new Date().toISOString() })
    await stickyDb.notes.put(updated)
    return updated
  })
}

export async function changeSticky(id: string, change: (note: StickyNote) => StickyNote): Promise<void> {
  await stickyDb.transaction('rw', stickyDb.notes, async (stickyDb) => {
    const current = await stickyDb.notes.get(id)
    if (!current) throw new Error('The note no longer exists.')
    const changed = change(current)
    if (current.sealed && (changed.title !== current.title || changed.text !== current.text ||
      JSON.stringify(changed.sealed) !== JSON.stringify(current.sealed) || changed.items !== null ||
      changed.labels.length || changed.reminder || changed.icon || changed.links?.length)) throw new Error('Unlock the note to change protected content.')
    await stickyDb.notes.put(stickyNoteSchema.parse({ ...changed, id, revision: current.revision + 1, updatedAt: new Date().toISOString() }))
  })
}

export async function permanentlyDeleteSticky(id: string): Promise<void> {
  await stickyDb.transaction('rw', stickyDb.notes, stickyDb.versions, stickyDb.attachments, async (stickyDb) => {
    const note = await stickyDb.notes.get(id)
    if (!note?.deletedAt) throw new Error('Only notes in Trash can be permanently deleted.')
    await stickyDb.versions.where('noteId').equals(id).delete()
    await stickyDb.attachments.where('noteId').equals(id).delete()
    await stickyDb.notes.delete(id)
  })
}

export async function cleanupStickyTrash(): Promise<void> {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000
  await stickyDb.transaction('rw', stickyDb.notes, stickyDb.versions, stickyDb.attachments, async (stickyDb) => {
    const expired = (await stickyDb.notes.toArray()).filter(note => note.deletedAt && Date.parse(note.deletedAt) <= cutoff)
    for (const note of expired) {
      await stickyDb.versions.where('noteId').equals(note.id).delete()
      await stickyDb.attachments.where('noteId').equals(note.id).delete()
      await stickyDb.notes.delete(note.id)
    }
  })
}

export async function completeReminder(id: string): Promise<void> {
  await changeSticky(id, note => {
    const reminder = note.reminder
    if (!reminder) throw new Error('The reminder no longer exists.')
    return {
      ...note,
      reminder: reminder.repeat === 'none' ? null : {
        ...reminder, dueAt: nextReminderDate(reminder.dueAt, reminder.repeat, new Date(), reminder.anchorDay), notifiedAt: null, snoozedUntil: null,
      },
    }
  })
}

export async function saveAttachment(attachment: StickyAttachment): Promise<void> {
  validateAttachment(attachment)
  await stickyDb.transaction('rw', stickyDb.notes, stickyDb.attachments, async (stickyDb) => {
    const note = await stickyDb.notes.get(attachment.noteId)
    if (!note || note.deletedAt || note.sealed) throw new Error('Unlock an active note before adding attachments.')
    const existing = await stickyDb.attachments.where('noteId').equals(note.id).toArray()
    const replacing = existing.find(file => file.id === attachment.id)
    const size = existing.reduce((total, file) => total + file.blob.size, 0) - (replacing?.blob.size ?? 0) + attachment.blob.size
    if (size > MAX_NOTE_MEDIA_BYTES) throw new Error('Each note can use up to 30 MB of attachments.')
    await stickyDb.attachments.put(attachment)
  })
}

export async function removeAttachment(id: string): Promise<void> {
  await stickyDb.attachments.delete(id)
}

export async function addTemplate(template: StickyTemplate): Promise<void> {
  await stickyDb.templates.add(templateSchema.parse(template))
}

export async function removeTemplate(id: string): Promise<void> {
  await stickyDb.templates.delete(id)
}

export async function saveView(view: StickySavedView): Promise<void> {
  await stickyDb.views.put(viewSchema.parse(view))
}

export async function removeView(id: string): Promise<void> {
  await stickyDb.views.delete(id)
}

export async function renameStickyLabel(previous: string, next: string): Promise<void> {
  const label = next.trim()
  if (!label || label.length > 40) throw new Error('Labels must contain between 1 and 40 characters.')
  await stickyDb.transaction('rw', stickyDb.notes, async (stickyDb) => {
    const notes = await stickyDb.notes.toArray()
    const affected = notes.filter(note => !note.sealed && note.labels.includes(previous))
    for (const note of affected) {
      await stickyDb.notes.put(stickyNoteSchema.parse({
        ...note, labels: [...new Set(note.labels.map(value => value === previous ? label : value))],
        revision: note.revision + 1, updatedAt: new Date().toISOString(),
      }))
    }
  })
}

export async function deleteStickyLabel(label: string): Promise<void> {
  await stickyDb.transaction('rw', stickyDb.notes, async (stickyDb) => {
    const notes = await stickyDb.notes.toArray()
    for (const note of notes.filter(entry => !entry.sealed && entry.labels.includes(label))) {
      await stickyDb.notes.put(stickyNoteSchema.parse({
        ...note, labels: note.labels.filter(value => value !== label),
        revision: note.revision + 1, updatedAt: new Date().toISOString(),
      }))
    }
  })
}

export async function bulkChangeSticky(ids: string[], change: 'archive' | 'trash' | 'restore'): Promise<void> {
  await stickyDb.transaction('rw', stickyDb.notes, async (stickyDb) => {
    for (const id of ids) {
      const current = await stickyDb.notes.get(id)
      if (!current || current.sealed) continue
      const changed = change === 'archive'
        ? { ...current, archived: true }
        : change === 'trash'
          ? { ...current, deletedAt: new Date().toISOString() }
          : { ...current, deletedAt: null }
      await stickyDb.notes.put(stickyNoteSchema.parse({
        ...changed, revision: current.revision + 1, updatedAt: new Date().toISOString(),
      }))
    }
  })
}

export async function protectSticky(id: string, password: string): Promise<void> {
  const storageIdentity = useStorageState.getState().identity
  const [note, attachments, versions] = await Promise.all([
    stickyDb.notes.get(id),
    stickyDb.attachments.where('noteId').equals(id).toArray(),
    stickyDb.versions.where('noteId').equals(id).toArray(),
  ])
  if (!note || note.deletedAt || note.sealed) throw new Error('Only active, unprotected notes can be protected.')
  attachments.forEach(validateAttachment)
  const currentVersion = {
    id: crypto.randomUUID(), noteId: note.id, savedAt: new Date().toISOString(),
    title: note.title, text: note.text, items: note.items,
  }
  const lastVersion = versions[versions.length - 1]
  const preservedVersions = lastVersion?.title === currentVersion.title &&
    lastVersion?.text === currentVersion.text &&
    JSON.stringify(lastVersion?.items) === JSON.stringify(currentVersion.items)
    ? versions
    : [...versions, currentVersion]
  const sealed = await createProtectedPayload(note, password, attachments, preservedVersions)
  assertStorageIdentity(storageIdentity)
  await stickyDb.transaction('rw', stickyDb.notes, stickyDb.versions, stickyDb.attachments, async (stickyDb) => {
    const current = await stickyDb.notes.get(id)
    const currentAttachments = await stickyDb.attachments.where('noteId').equals(id).toArray()
    const sameAttachments = attachments.length === currentAttachments.length && attachments.every(attachment => {
      const latest = currentAttachments.find(candidate => candidate.id === attachment.id)
      return latest && latest.name === attachment.name && latest.kind === attachment.kind &&
        latest.mimeType === attachment.mimeType && latest.blob.size === attachment.blob.size &&
        JSON.stringify(latest.drawing) === JSON.stringify(attachment.drawing)
    })
    if (!current || current.revision !== note.revision || !sameAttachments || current.sealed || current.deletedAt) {
      throw new StickyConflictError()
    }
    await stickyDb.versions.where('noteId').equals(id).delete()
    await stickyDb.attachments.where('noteId').equals(id).delete()
    await stickyDb.notes.put({
      ...current, title: 'Locked note', text: '', items: null, labels: [], color: 'default',
      pinned: false, favorite: false, reminder: null, icon: null, links: [], sealed,
      revision: current.revision + 1, updatedAt: new Date().toISOString(),
    })
  })
}

export async function unlockSticky(note: StickyNote, password: string) {
  if (!note.sealed) throw new Error('This note is not protected.')
  const payload = await openPayload(note.sealed, password)
  const restored = restoreProtectedPayload(note, payload)
  return { ...restored, versions: payload.versions, password }
}

export async function saveProtectedSticky(
  note: StickyNote,
  password: string,
  attachments: StickyAttachment[],
  versions: StickyVersion[],
): Promise<StickyNote> {
  const storageIdentity = useStorageState.getState().identity
  const current = await stickyDb.notes.get(note.id)
  if (!current?.sealed || current.revision !== note.revision) throw new StickyConflictError()
  for (const attachment of attachments) validateAttachment(attachment)
  if (attachments.some(attachment => attachment.noteId !== note.id) ||
    attachments.reduce((total, attachment) => total + attachment.blob.size, 0) > MAX_NOTE_MEDIA_BYTES) {
    throw new Error('Protected note attachment data is invalid or exceeds 30 MB.')
  }
  const sealed = await createProtectedPayload(note, password, attachments, versions)
  assertStorageIdentity(storageIdentity)
  return stickyDb.transaction('rw', stickyDb.notes, stickyDb.versions, stickyDb.attachments, async (stickyDb) => {
    const latest = await stickyDb.notes.get(note.id)
    if (!latest?.sealed || latest.revision !== note.revision) throw new StickyConflictError()
    const updated = stickyNoteSchema.parse({
      ...note, title: 'Locked note', text: '', items: null, labels: [], color: 'default',
      pinned: false, favorite: false, reminder: null, icon: null, links: [], sealed,
      revision: latest.revision + 1, updatedAt: new Date().toISOString(),
    })
    await stickyDb.attachments.where('noteId').equals(note.id).delete()
    await stickyDb.versions.where('noteId').equals(note.id).delete()
    await stickyDb.notes.put(updated)
    return updated
  })
}

export async function claimDueReminders(): Promise<StickyNote[]> {
  return stickyDb.transaction('rw', stickyDb.notes, async (stickyDb) => {
    const now = new Date().toISOString()
    const due = (await stickyDb.notes.toArray()).filter(note =>
      !note.deletedAt && note.reminder && !note.reminder.notifiedAt && (note.reminder.snoozedUntil ?? note.reminder.dueAt) <= now)
    for (const note of due) {
      // Delivery metadata does not change note content or invalidate an open editor.
      await stickyDb.notes.put({ ...note, reminder: { ...note.reminder!, notifiedAt: now } })
    }
    return due
  })
}

export async function exportStickyData() {
  const snapshot = await stickyDb.transaction('r', [stickyDb.notes, stickyDb.versions, stickyDb.attachments, stickyDb.templates, stickyDb.views], async (stickyDb) => ({
    notes: await stickyDb.notes.toArray(),
    versions: await stickyDb.versions.toArray(),
    attachments: await stickyDb.attachments.toArray(),
    templates: await stickyDb.templates.toArray(),
    views: await stickyDb.views.toArray(),
  }))
  return { ...snapshot, attachments: await Promise.all(snapshot.attachments.map(encodeAttachment)) }
}

export async function importStickyData(data: unknown): Promise<number> {
  const parsed = z.object({
    notes: z.array(stickyNoteSchema), versions: z.array(versionSchema),
    attachments: z.array(encodedAttachmentSchema).default([]),
    templates: z.array(templateSchema).default([]), views: z.array(viewSchema).default([]),
  }).parse(data)
  const ids = new Set(parsed.notes.map(note => note.id))
  if (ids.size !== parsed.notes.length || new Set(parsed.versions.map(version => version.id)).size !== parsed.versions.length ||
    parsed.versions.some(version => !ids.has(version.noteId))) {
    throw new Error('Backup contains duplicate IDs or orphaned versions.')
  }
  const attachments = parsed.attachments.map(decodeAttachment)
  const protectedIds = new Set(parsed.notes.filter(note => note.sealed).map(note => note.id))
  if (new Set(attachments.map(file => file.id)).size !== attachments.length ||
    attachments.some(file => !ids.has(file.noteId) || protectedIds.has(file.noteId)) ||
    parsed.versions.some(version => protectedIds.has(version.noteId)) ||
    parsed.notes.some(note => note.sealed && (note.text || note.title !== 'Locked note' || note.items || note.labels.length || note.links?.length || note.icon || note.reminder))) {
    throw new Error('Backup has invalid media references or unprotected content for an encrypted note.')
  }
  for (const id of ids) {
    if (attachments.filter(file => file.noteId === id).reduce((total, file) => total + file.blob.size, 0) > MAX_NOTE_MEDIA_BYTES) throw new Error('A note exceeds the 30 MB media limit.')
  }
  if (attachments.length > 10_000 || parsed.versions.length > 100_000 || parsed.templates.length > 10_000 || parsed.views.length > 1_000) {
    throw new Error('Backup exceeds a supported item limit.')
  }
  return stickyDb.transaction('rw', [stickyDb.notes, stickyDb.versions, stickyDb.attachments, stickyDb.templates, stickyDb.views], async (stickyDb) => {
    const existing = new Set(await stickyDb.notes.toCollection().primaryKeys())
    const fresh = parsed.notes.filter(note => !existing.has(note.id))
    const freshIds = new Set(fresh.map(note => note.id))
    const versions = parsed.versions.filter(version => freshIds.has(version.noteId))
    for (const version of versions) {
      if (await stickyDb.versions.get(version.id)) throw new Error('Backup contains a version ID already in use.')
    }
    await stickyDb.notes.bulkAdd(fresh)
    await stickyDb.versions.bulkAdd(versions)
    await stickyDb.attachments.bulkAdd(attachments.filter(file => freshIds.has(file.noteId)))
    for (const template of parsed.templates) if (!await stickyDb.templates.get(template.id)) await stickyDb.templates.add(template)
    for (const view of parsed.views) if (!await stickyDb.views.get(view.id)) await stickyDb.views.add(view)
    return fresh.length
  })
}
