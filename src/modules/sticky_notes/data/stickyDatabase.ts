import Dexie, { type Table } from 'dexie'
import type { StickyAttachment, StickyNote, StickySavedView, StickyTemplate, StickyVersion } from '../domain/stickyNote'

class StickyDatabase extends Dexie {
  notes!: Table<StickyNote, string>
  versions!: Table<StickyVersion, string>
  attachments!: Table<StickyAttachment, string>
  templates!: Table<StickyTemplate, string>
  views!: Table<StickySavedView, string>

  constructor() {
    super('sticky-notes-db')
    this.version(1).stores({
      notes: 'id, updatedAt, deletedAt',
      versions: 'id, noteId, savedAt',
    })
    this.version(2).stores({
      notes: 'id, updatedAt, deletedAt',
      versions: 'id, noteId, savedAt',
      attachments: 'id, noteId',
      templates: 'id, name',
      views: 'id, name',
    })
  }
}

export const stickyDb = new StickyDatabase()
