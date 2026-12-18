import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { folderRepository } from '../src/modules/notes/data/repositories/FolderRepository'
import { localNotesDb } from '../src/modules/notes/data/datasources/notesDatabase'
import type { Folder } from '../src/modules/notes/data/models/Folder'
import type { Note } from '../src/modules/notes/data/models/Note'
import { getFolderPath } from '../src/modules/notes/domain/folderHierarchy'
import { CreateFolderUseCase } from '../src/modules/notes/domain/usecases/CreateFolderUseCase'
import { useStorageState } from '../src/core/persistence/runtime'
import { QuillClient } from '../src/core/persistence/quillClient'

const now = '2026-12-18T00:00:00Z'
function folder(id: string, parentId: string | null, level: number, isDeleted = false): Folder {
  return { id, parentId, level, name: id, description: `${id} description`, color: 'blue',
    createdAt: now, updatedAt: now, isDeleted }
}
const folders = [
  folder('a', null, 1), folder('b', null, 1), folder('destination', 'b', 2),
  folder('source', 'a', 2), folder('leaf', 'source', 3), folder('trashed', 'source', 3, true),
]
const note: Note = {
  id: 'note', folderId: 'leaf', title: 'Keep all metadata', content: 'Keep this content',
  contentHtml: '<p>Keep this content</p>', tags: ['tag'], isPinned: true, isFavorite: true,
  createdAt: now, updatedAt: now, isDeleted: false, sync: false, userId: '',
}

beforeEach(async () => {
  useStorageState.setState({ status: 'guest', client: null, error: null })
  await localNotesDb.folders.clear()
  await localNotesDb.notes.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useStorageState.getState().client?.close()
  useStorageState.setState({ status: 'guest', client: null, error: null })
})

describe('Notes folder moves', () => {
  it('moves a whole subtree into a subfolder and back to the top level without changing notes', async () => {
    await localNotesDb.folders.bulkAdd(folders)
    await localNotesDb.notes.add(note)
    await folderRepository.moveFolder('source', 'destination')
    expect(await localNotesDb.folders.get('source')).toMatchObject({ parentId: 'destination', level: 3, description: 'source description' })
    expect(await localNotesDb.folders.get('leaf')).toMatchObject({ parentId: 'source', level: 4 })
    expect(await localNotesDb.folders.get('trashed')).toMatchObject({ parentId: 'source', level: 4, isDeleted: true })
    expect(getFolderPath(await localNotesDb.folders.toArray(), 'leaf').map(item => item.id)).toEqual(['b', 'destination', 'source', 'leaf'])
    expect(await localNotesDb.folders.get('a')).toEqual(folders[0])
    expect(await localNotesDb.notes.get(note.id)).toEqual(note)
    await folderRepository.moveFolder('source', null)
    expect(await localNotesDb.folders.get('source')).toMatchObject({ parentId: null, level: 1 })
    expect(await localNotesDb.folders.get('leaf')).toMatchObject({ parentId: 'source', level: 2 })
    expect(await localNotesDb.notes.get(note.id)).toEqual(note)
  })

  it.each([
    ['source', 'source', /itself/],
    ['source', 'leaf', /subfolders/],
    ['source', 'missing', /unavailable/],
    ['source', 'trashed', /subfolders/],
    ['source', 'a', /different destination/],
    ['missing', 'b', /unavailable/],
    ['trashed', 'b', /unavailable/],
  ])('rejects an invalid move from %s to %s without writes', async (id, parentId, message) => {
    await localNotesDb.folders.bulkAdd(folders)
    await expect(folderRepository.moveFolder(id, parentId)).rejects.toThrow(message)
    expect(await localNotesDb.folders.toArray()).toEqual([...folders].sort((a, b) => a.id.localeCompare(b.id)))
  })

  it('rejects a deleted destination or a destination beneath a deleted parent', async () => {
    await localNotesDb.folders.bulkAdd([...folders, folder('deleted-parent', null, 1, true), folder('orphan', 'deleted-parent', 2)])
    await expect(folderRepository.moveFolder('source', 'deleted-parent')).rejects.toThrow('unavailable')
    await expect(folderRepository.moveFolder('source', 'orphan')).rejects.toThrow('unavailable')
    expect(await localNotesDb.folders.get('source')).toEqual(folders[3])
  })

  it('rolls back the entire subtree if a local write fails', async () => {
    await localNotesDb.folders.bulkAdd(folders)
    vi.spyOn(localNotesDb.folders, 'bulkPut').mockImplementationOnce(async () => {
      await localNotesDb.folders.put({ ...folders[3], parentId: 'destination', level: 3 })
      throw new Error('Write failed')
    })
    await expect(folderRepository.moveFolder('source', 'destination')).rejects.toThrow('Write failed')
    expect(await localNotesDb.folders.get('source')).toEqual(folders[3])
    expect(await localNotesDb.folders.get('leaf')).toEqual(folders[4])
  })

  it('supports creating folders beneath subfolders and rejects a missing parent', async () => {
    await localNotesDb.folders.bulkAdd(folders)
    const created = await new CreateFolderUseCase().execute({ name: 'Deeper', parentId: 'leaf', level: 4 })
    expect(await localNotesDb.folders.get(created.id)).toMatchObject({ parentId: 'leaf', level: 4 })
    await expect(new CreateFolderUseCase().execute({ name: 'Invalid', parentId: 'missing', level: 3 })).rejects.toThrow('Parent folder not found')
  })

  it.each([false, true])('uses an atomic remote transaction without guest writes (failure: %s)', async failWrite => {
    const encode = (item: Folder) => ({ ...item, isDeleted: Number(item.isDeleted), _present: Object.keys(item), _chunks: null })
    let saved = folders.map(encode)
    let pending = saved.map(item => ({ ...item }))
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname
      calls.push(path)
      if (path.endsWith('/$transactions')) {
        expect(JSON.parse(String(init.body)).database).toBe('appz-move')
        return Response.json({ id: 'move-transaction' })
      }
      if (path.endsWith('/commit')) {
        saved = pending
        return Response.json({ state: 'Committed' })
      }
      if (path.endsWith('/rollback')) {
        pending = saved.map(item => ({ ...item }))
        return Response.json({ state: 'RolledBack' })
      }
      expect(new Headers(init.headers).get('X-Quill-Transaction-Id')).toBe('move-transaction')
      const body = JSON.parse(String(init.body))
      const results = body.operations.map((operation: { op: string; key?: { id: string }; value: ReturnType<typeof encode> }) => {
        if (operation.op === 'queryTable') return { status: 200, value: pending }
        if (operation.op === 'getTable') return { status: 200, value: pending.filter(item => item.id === operation.key?.id) }
        if (operation.op === 'putTable') {
          if (failWrite && operation.value.id === 'leaf') return { status: 403 }
          pending = pending.map(item => item.id === operation.value.id ? operation.value : item)
          return { status: 200, value: [] }
        }
        throw new Error(`Unexpected operation: ${operation.op}`)
      })
      return Response.json({ committed: false, results })
    }))
    useStorageState.setState({ status: 'remote', client: new QuillClient({
      endpoint: 'https://localhost:1980', database: 'appz-move', restPath: '/api',
    }, 'fixture-token') })
    if (failWrite) {
      await expect(folderRepository.moveFolder('source', 'destination')).rejects.toThrow('batch operation failed')
      expect(saved).toEqual(folders.map(encode))
      expect(calls).toContain('/api/$transactions/move-transaction/rollback')
      expect(calls).not.toContain('/api/$transactions/move-transaction/commit')
    } else {
      await folderRepository.moveFolder('source', 'destination')
      expect(saved.find(item => item.id === 'source')).toMatchObject({ parentId: 'destination', level: 3 })
      expect(saved.find(item => item.id === 'leaf')).toMatchObject({ parentId: 'source', level: 4 })
      expect(calls).toContain('/api/$transactions/move-transaction/commit')
    }
    expect(await localNotesDb.folders.count()).toBe(0)
  })
})
