import type { Folder } from '../data/models/Folder'

export function getFolderPath(folders: Folder[], folderId: string | null): Folder[] {
  const byId = new Map(folders.map(folder => [folder.id, folder]))
  const path: Folder[] = []
  const seen = new Set<string>()
  let id = folderId
  while (id !== null) {
    if (seen.has(id)) throw new Error('The folder hierarchy contains a cycle.')
    seen.add(id)
    const folder = byId.get(id)
    if (!folder || folder.isDeleted) throw new Error('The folder or one of its parents is unavailable.')
    path.unshift(folder)
    id = folder.parentId
  }
  return path
}

export function getFolderSubtree(folders: Folder[], folderId: string): Folder[] {
  const root = folders.find(folder => folder.id === folderId)
  if (!root) throw new Error('Folder not found.')
  const byParent = new Map<string | null, Folder[]>()
  for (const folder of folders) {
    const siblings = byParent.get(folder.parentId) ?? []
    siblings.push(folder)
    byParent.set(folder.parentId, siblings)
  }
  const subtree = [root]
  const seen = new Set([root.id])
  for (let index = 0; index < subtree.length; index++) {
    for (const child of byParent.get(subtree[index].id) ?? []) {
      if (seen.has(child.id)) throw new Error('The folder hierarchy contains a cycle.')
      seen.add(child.id)
      subtree.push(child)
    }
  }
  return subtree
}
