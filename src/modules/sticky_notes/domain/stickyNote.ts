export type StickyColor = 'default' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'blue' | 'violet' | 'pink'
export type StickyRepeat = 'none' | 'daily' | 'weekly' | 'monthly'

export interface ChecklistItem {
  id: string
  text: string
  checked: boolean
}

export interface StickyReminder {
  dueAt: string
  repeat: StickyRepeat
  notifiedAt: string | null
  anchorDay?: number
  snoozedUntil?: string | null
}

export interface StickyNote {
  id: string
  title: string
  text: string
  items: ChecklistItem[] | null
  labels: string[]
  color: StickyColor
  pinned: boolean
  favorite: boolean
  archived: boolean
  deletedAt: string | null
  reminder: StickyReminder | null
  createdAt: string
  updatedAt: string
  revision: number
  order: number
  icon?: StickyIcon | null
  links?: StickyLink[]
  sealed?: SealedNote | null
}

export interface StickyIcon {
  name: string
  svg: string
}

export interface StickyLink {
  kind: 'sticky' | 'task' | 'note'
  id: string
  title: string
}

export interface SealedNote {
  version: 1
  salt: string
  iv: string
  ciphertext: string
}

export interface DrawingStroke {
  color: string
  width: number
  points: { x: number; y: number }[]
}

export interface StickyAttachment {
  id: string
  noteId: string
  name: string
  kind: 'image' | 'audio' | 'drawing'
  mimeType: string
  blob: Blob
  drawing?: DrawingStroke[]
}

export interface StickyTemplate {
  id: string
  name: string
  text: string
  items: ChecklistItem[] | null
  icon?: StickyIcon | null
}

export interface StickySavedView {
  id: string
  name: string
  query: string
}

export interface StickyVersion {
  id: string
  noteId: string
  savedAt: string
  title: string
  text: string
  items: ChecklistItem[] | null
}

export function newStickyNote(items: ChecklistItem[] | null = null): StickyNote {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(), title: '', text: '', items, labels: [], color: 'default',
    pinned: false, favorite: false, archived: false, deletedAt: null, reminder: null,
    createdAt: now, updatedAt: now, revision: 0, order: Date.now(),
  }
}

export function noteText(note: StickyNote): string {
  return [note.title, note.text, ...(note.items?.map(item => item.text) ?? []), ...note.labels].join(' ')
}

export function nextReminderDate(dueAt: string, repeat: Exclude<StickyRepeat, 'none'>, now = new Date(), anchorDay?: number): string {
  const initial = new Date(dueAt)
  if (Number.isNaN(initial.getTime())) throw new Error('Invalid reminder date')
  const elapsedDays = Math.floor((now.getTime() - initial.getTime()) / 86_400_000)
  const elapsedMonths = (now.getFullYear() - initial.getFullYear()) * 12 + now.getMonth() - initial.getMonth()
  let step = Math.max(0, (repeat === 'monthly' ? elapsedMonths : Math.floor(elapsedDays / (repeat === 'weekly' ? 7 : 1))) - 1)
  let candidate: Date
  do {
    step++
    candidate = new Date(initial)
    if (repeat === 'daily') candidate.setDate(initial.getDate() + step)
    if (repeat === 'weekly') candidate.setDate(initial.getDate() + step * 7)
    if (repeat === 'monthly') {
      candidate.setDate(1)
      candidate.setMonth(initial.getMonth() + step)
      const lastDay = new Date(candidate.getFullYear(), candidate.getMonth() + 1, 0).getDate()
      candidate.setDate(Math.min(anchorDay ?? initial.getDate(), lastDay))
    }
  } while (candidate <= now)
  return candidate.toISOString()
}
