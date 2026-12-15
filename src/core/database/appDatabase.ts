import Dexie, { Table } from 'dexie'
import { InAppNotification } from './models/InAppNotification'
import { BreakSettings } from '../../modules/break_timer/data/models/BreakSettings'
import { createStorageDatabase } from '../persistence/storage'

export class AppDatabase extends Dexie {
  inAppNotifications!: Table<InAppNotification>
  breakSettings!: Table<BreakSettings>

  constructor() {
    super('appz-db')

    // Version 1: Initial schema (for any legacy data migrations)
    this.version(1).stores({})

    // Version 2: Add in-app notifications table
    this.version(2).stores({
      inAppNotifications: `
        id,
        type,
        taskId,
        isRead,
        createdAt
      `
    })

    // Version 3: Add breakSettings table
    this.version(3).stores({
      inAppNotifications: `
        id,
        type,
        taskId,
        isRead,
        createdAt
      `,
      breakSettings: `
        id,
        createdAt,
        updatedAt
      `
    })

    // Version 4: Reserved for future schema changes
  }
}

export const localAppDb = new AppDatabase()
export const db = createStorageDatabase<{ inAppNotifications: InAppNotification; breakSettings: BreakSettings }>(localAppDb, {
  inAppNotifications: { name: 'InAppNotifications', fields: {
    id: 'text', type: 'text', title: 'text', message: 'text', taskId: 'text', taskTitle: 'text', taskRoute: 'text',
    isRead: 'boolean', createdAt: 'text', readAt: 'text',
  } },
  breakSettings: { name: 'BreakSettings', fields: {
    id: 'text', breakInterval: 'integer', workingHoursStart: 'text', workingHoursEnd: 'text', createdAt: 'text', updatedAt: 'text',
  } },
})