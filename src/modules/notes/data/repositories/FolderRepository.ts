import { Folder } from '../models/Folder'
import { notesDb } from '../datasources/notesDatabase'
import { getFolderPath, getFolderSubtree } from '../../domain/folderHierarchy'

export class FolderRepository {
  async createFolder(folder: Folder): Promise<string> {
    return notesDb.folders.add(folder)
  }

  async updateFolder(folder: Folder): Promise<void> {
    folder.updatedAt = new Date().toISOString()
    await notesDb.folders.put(folder)
  }

  async moveFolder(folderId: string, parentId: string | null): Promise<void> {
    await notesDb.transaction('rw', notesDb.folders, async tx => {
      const folders = await tx.folders.toArray()
      const sourcePath = getFolderPath(folders, folderId)
      const folder = sourcePath[sourcePath.length - 1]
      const subtree = getFolderSubtree(folders, folderId)
      if (subtree.some(item => item.id === parentId)) {
        throw new Error('A folder cannot be moved into itself or one of its subfolders.')
      }
      if (folder.parentId === parentId) throw new Error('Choose a different destination.')
      const destinationPath = getFolderPath(folders, parentId)
      const levels = new Map<string, number>()
      const updatedAt = new Date().toISOString()
      const moved = subtree.map(item => {
        let level = destinationPath.length + 1
        if (item.id !== folderId) {
          const parentLevel = item.parentId === null ? undefined : levels.get(item.parentId)
          if (parentLevel === undefined) throw new Error('The folder hierarchy is inconsistent.')
          level = parentLevel + 1
        }
        levels.set(item.id, level)
        return { ...item, parentId: item.id === folderId ? parentId : item.parentId, level, updatedAt }
      })
      await tx.folders.bulkPut(moved)
    })
  }

  async deleteFolder(id: string): Promise<void> {
    const folder = await notesDb.folders.get(id)
    if (folder) {
      folder.isDeleted = true
      folder.updatedAt = new Date().toISOString()
      await notesDb.folders.put(folder)
    }
  }

  async getFolderById(id: string): Promise<Folder | undefined> {
    return notesDb.folders.get(id)
  }

  async getRootFolders(): Promise<Folder[]> {
    const allFolders = await notesDb.folders.toArray()
    return allFolders.filter(f => f.parentId === null && !f.isDeleted)
  }

  async getSubFolders(parentId: string): Promise<Folder[]> {
    const allFolders = await notesDb.folders.toArray()
    return allFolders.filter(f => f.parentId === parentId && !f.isDeleted)
  }

  async getAllFolders(): Promise<Folder[]> {
    return notesDb.folders.toArray()
  }

  async restoreFolder(id: string): Promise<void> {
    const folder = await notesDb.folders.get(id)
    if (folder) {
      folder.isDeleted = false
      folder.updatedAt = new Date().toISOString()
      await notesDb.folders.put(folder)
    }
  }

  async permanentlyDeleteFolder(id: string): Promise<void> {
    await notesDb.folders.delete(id)
  }
}

export const folderRepository = new FolderRepository()
