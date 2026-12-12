import type { GlobalSearchModule } from '../../../core/services/globalSearch'
import { folderRepository, noteRepository } from './repositories'

export const notesSearchModule: GlobalSearchModule = {
  id: 'notes',
  label: 'Notes',
  icon: 'lucide:notebook-pen',
  getItems: async () => {
    const [folders, notes] = await Promise.all([
      folderRepository.getAllFolders(),
      noteRepository.getActiveNotes(),
    ])
    const visibleFolderIds = new Set<string>()
    const addChildren = (parentId: string | null) => {
      for (const folder of folders) {
        if (folder.parentId === parentId && !folder.isDeleted) {
          visibleFolderIds.add(folder.id)
          addChildren(folder.id)
        }
      }
    }
    addChildren(null)

    return [
      ...folders.filter(folder => visibleFolderIds.has(folder.id)).map(folder => ({
        id: `folder:${folder.id}`,
        title: folder.name,
        description: folder.description ?? '',
        type: folder.parentId ? 'Subfolder' : 'Folder',
        path: `/notes/folder/${folder.id}`,
      })),
      ...notes.filter(note => visibleFolderIds.has(note.folderId)).map(note => ({
        id: `note:${note.id}`,
        title: note.title,
        description: new DOMParser().parseFromString(note.contentHtml || note.content, 'text/html').body.textContent ?? '',
        type: 'Note',
        path: `/notes/editor/${note.id}`,
      })),
    ]
  },
}
