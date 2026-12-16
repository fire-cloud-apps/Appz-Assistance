import Dexie, { Table } from 'dexie'
import { Folder } from '../models/Folder'
import { Note } from '../models/Note'
import { createStorageDatabase } from '../../../../core/persistence/storage'

export class NotesDatabase extends Dexie {
  folders!: Table<Folder>
  notes!: Table<Note>

  constructor() {
    super('notes-db')

    this.version(2).stores({
      folders: `
        id,
        parentId,
        level,
        name,
        createdAt,
        updatedAt,
        isDeleted
      `,
      notes: `
        id,
        folderId,
        title,
        isPinned,
        isFavorite,
        createdAt,
        updatedAt,
        lastViewedAt,
        isDeleted,
        sync,
        userId
      `
    }).upgrade(tx => {
      return tx.table('notes').toCollection().modify(note => {
        if (note.sync === undefined) note.sync = false
        if (note.userId === undefined) note.userId = ''
      })
    })
  }
}

export const localNotesDb = new NotesDatabase()
export const notesDb = createStorageDatabase<{ folders: Folder; notes: Note }>(localNotesDb, {
  folders: { name: 'NoteFolders', fields: {
    id: 'text', parentId: 'text', level: 'integer', name: 'text', description: 'text', color: 'text', icon: 'text',
    createdAt: 'text', updatedAt: 'text', isDeleted: 'boolean',
  } },
  notes: { name: 'Notes', fields: {
    id: 'text', folderId: 'text', title: 'text', icon: 'json', content: 'text', contentHtml: 'text', tags: 'json', color: 'text',
    isPinned: 'boolean', isFavorite: 'boolean', createdAt: 'text', updatedAt: 'text', lastViewedAt: 'text',
    isDeleted: 'boolean', sync: 'boolean', userId: 'text',
  }, additiveFields: ['icon'] },
})
