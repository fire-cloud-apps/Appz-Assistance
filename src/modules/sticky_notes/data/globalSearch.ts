import type { GlobalSearchModule } from '../../../core/services/globalSearch'
import { stickyDb } from './stickyDatabase'
import { noteText } from '../domain/stickyNote'

export const stickySearchModule: GlobalSearchModule = {
  id: 'sticky-notes',
  label: 'Sticky Notes',
  icon: 'lucide:sticky-note',
  getItems: async () => (await stickyDb.notes.toArray())
    .filter(note => !note.deletedAt)
    .map(note => ({
      id: note.id,
      title: note.title || 'Untitled note',
      description: noteText(note),
      type: note.archived ? 'Archived sticky note' : 'Sticky note',
      path: `/sticky-notes/note/${note.id}`,
    })),
}
