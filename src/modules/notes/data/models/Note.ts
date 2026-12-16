import type { StoredIconData } from '../../../../core/components/StoredIcon'

export interface Note {
  id: string
  folderId: string
  title: string
  icon?: StoredIconData | null
  content: string
  contentHtml?: string
  tags?: string[]
  color?: string
  isPinned: boolean
  isFavorite: boolean
  createdAt: string
  updatedAt: string
  lastViewedAt?: string
  isDeleted: boolean
  sync: boolean
  userId: string
}
