import { folderRepository, noteRepository } from '../../notes/data/repositories'
import { taskManagerDb } from '../../../core/database/taskManagerDatabase'
import type { Note } from '../../notes/data/models/Note'
import type { Task } from '../../task_manager/data/models/Task'
import type { StickyNote } from '../domain/stickyNote'
import { changeSticky } from './stickyRepository'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

export async function convertStickyToTask(note: StickyNote): Promise<string> {
  if (note.sealed) throw new Error('Unlock this note before converting it to a task.')
  const taskId = crypto.randomUUID()
  const now = new Date().toISOString()
  const openItems = note.items?.filter(item => !item.checked).map(item => item.text.trim()).filter(Boolean) ?? []
  const task: Task = {
    id: taskId,
    parentTaskId: null,
    taskLevel: 0,
    title: note.title.trim() || note.text.trim().split('\n')[0]?.slice(0, 100) || 'Sticky note task',
    description: [...[note.text.trim(), ...openItems].filter(Boolean), `Source sticky note: /sticky-notes/note/${note.id}`].join('\n'),
    status: 'Pending',
    priority: 'Medium',
    dueDate: null,
    dueTime: null,
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
    isArchived: false,
    completedAt: null,
    sync: false,
    userId: '',
  }
  await taskManagerDb.tasks.add(task)
  try {
    await changeSticky(note.id, current => ({
      ...current,
      links: [...(current.links ?? []).filter(link => !(link.kind === 'task' && link.id === taskId)), { kind: 'task', id: taskId, title: task.title }],
    }))
  } catch (reason) {
    await taskManagerDb.tasks.delete(taskId)
    throw reason
  }
  return taskId
}

export async function promoteStickyToNotes(note: StickyNote, folderId: string, move: boolean): Promise<string> {
  if (note.sealed) throw new Error('Unlock this note before promoting it.')
  const folders = await folderRepository.getAllFolders()
  if (!folders.some(folder => folder.id === folderId && !folder.isDeleted)) throw new Error('Choose an active Notes folder.')
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const content = note.items
    ? `<ul data-type="taskList">${note.items.map(item => `<li data-type="taskItem" data-checked="${item.checked}"><label><input type="checkbox"${item.checked ? ' checked' : ''}><span></span></label><div><p>${escapeHtml(item.text)}</p></div></li>`).join('')}</ul>`
    : ''
  const sourceLink = `<p><a href="/sticky-notes/note/${note.id}">Source sticky note</a></p>`
  const promoted: Note = {
    id, folderId, title: note.title || 'Untitled note',
    content: note.items ? note.text : `${note.text}\n\n[Source sticky note](/sticky-notes/note/${note.id})`,
    contentHtml: note.items ? `${content}${sourceLink}` : '',
    tags: [...note.labels], isPinned: false, isFavorite: false, createdAt: now, updatedAt: now,
    isDeleted: false, sync: false, userId: '',
  }
  await noteRepository.createNote(promoted)
  try {
    await changeSticky(note.id, current => ({
      ...current,
      links: [...(current.links ?? []).filter(link => !(link.kind === 'note' && link.id === id)), { kind: 'note', id, title: promoted.title }],
      archived: move ? true : current.archived,
    }))
  } catch (reason) {
    await noteRepository.permanentlyDeleteNote(id)
    throw reason
  }
  return id
}
