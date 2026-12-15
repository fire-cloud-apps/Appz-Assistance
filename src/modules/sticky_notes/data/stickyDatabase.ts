import Dexie, { type Table } from 'dexie'
import type { StickyAttachment, StickyNote, StickySavedView, StickyTemplate, StickyVersion } from '../domain/stickyNote'
import { createStorageDatabase } from '../../../core/persistence/storage'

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

export const localStickyDb = new StickyDatabase()
export const stickyDb = createStorageDatabase<{
  notes: StickyNote; versions: StickyVersion; attachments: StickyAttachment; templates: StickyTemplate; views: StickySavedView
}>(localStickyDb, {
  notes: { name: 'StickyNotes', fields: {
    id: 'text', title: 'text', text: 'text', items: 'json', labels: 'json', color: 'text', pinned: 'boolean',
    favorite: 'boolean', archived: 'boolean', deletedAt: 'text', reminder: 'json', createdAt: 'text',
    updatedAt: 'text', revision: 'integer', order: 'real', icon: 'json', links: 'json', sealed: 'json',
  } },
  versions: { name: 'StickyVersions', fields: { id: 'text', noteId: 'text', savedAt: 'text', title: 'text', text: 'text', items: 'json' } },
  attachments: { name: 'StickyAttachments', fields: { id: 'text', noteId: 'text', name: 'text', kind: 'text', mimeType: 'text', blob: 'blob', drawing: 'json' } },
  templates: { name: 'StickyTemplates', fields: { id: 'text', name: 'text', text: 'text', items: 'json', icon: 'json' } },
  views: { name: 'StickyViews', fields: { id: 'text', name: 'text', query: 'text' } },
})
