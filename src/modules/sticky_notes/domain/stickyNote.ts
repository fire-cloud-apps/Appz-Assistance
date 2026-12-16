import type { StoredIconData } from '../../../core/components/StoredIcon'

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

export type StickyIcon = StoredIconData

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
    icon: {
      name: 'solar:pin-linear',
      // Solar by 480 Design, CC BY 4.0: https://icon-sets.iconify.design/solar/pin-linear/
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" d="M2 22L6.65323 17.342M19.0716 8.03562L15.9894 4.9502C13.8823 2.84101 12.8288 1.78641 11.6973 2.03606C10.5657 2.28571 10.0527 3.68593 9.02665 6.48636L8.3322 8.38177C8.05866 9.12835 7.92189 9.50164 7.67582 9.79038C7.56541 9.91994 7.43978 10.0357 7.30167 10.1351C6.99386 10.3567 6.61092 10.4623 5.84504 10.6735C4.11881 11.1494 3.2557 11.3873 2.93045 11.9521C2.78985 12.1962 2.71668 12.4734 2.71846 12.7552C2.72258 13.4071 3.35561 14.0408 4.62169 15.3081L8.73837 19.429C10.0125 20.7044 10.6496 21.3421 11.3052 21.3431C11.5816 21.3435 11.8532 21.2717 12.0933 21.1347C12.6629 20.8096 12.9021 19.9401 13.3806 18.2012C13.5909 17.4366 13.6961 17.0543 13.9169 16.7466C14.0136 16.6119 14.1257 16.489 14.251 16.3805C14.5372 16.1326 14.9081 15.9933 15.6498 15.7146L17.5669 14.9943C20.3364 13.9537 21.7211 13.4335 21.9652 12.3049C22.2092 11.1764 21.1633 10.1295 19.0716 8.03562Z"/></svg>',
    },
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
