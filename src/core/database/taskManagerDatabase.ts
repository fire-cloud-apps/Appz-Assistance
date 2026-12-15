import Dexie, { Table } from 'dexie'
import { Task } from '../../modules/task_manager/data/models'
import { TaskActivity } from './taskActivity'
import { createStorageDatabase } from '../persistence/storage'

export class TaskManagerDatabase extends Dexie {
  tasks!: Table<Task>
  taskActivities!: Table<TaskActivity>

  constructor() {
    super('task-manager-db')

    this.version(1).stores({
      tasks: `
        id,
        parentTaskId,
        taskLevel,
        status,
        priority,
        dueDate,
        createdAt,
        updatedAt,
        isDeleted,
        isArchived,
        archivedAt
      `,
      taskActivities: `
        id,
        taskId,
        createdAt
      `
    })

    this.version(2).stores({
      tasks: `
        id,
        parentTaskId,
        taskLevel,
        status,
        priority,
        dueDate,
        createdAt,
        updatedAt,
        isDeleted,
        isArchived,
        archivedAt,
        isRecurring,
        parentRecurrenceId,
        recurrenceInstanceId,
        recurrenceEndDate
      `,
      taskActivities: `
        id,
        taskId,
        createdAt
      `
    })

    this.version(3).stores({
      tasks: `
        id,
        parentTaskId,
        taskLevel,
        status,
        priority,
        dueDate,
        createdAt,
        updatedAt,
        isDeleted,
        isArchived,
        archivedAt,
        completedAt,
        isRecurring,
        parentRecurrenceId,
        recurrenceInstanceId,
        recurrenceEndDate
      `,
      taskActivities: `
        id,
        taskId,
        createdAt
      `
    })

    this.version(4).stores({
      tasks: `
        id,
        parentTaskId,
        taskLevel,
        status,
        priority,
        dueDate,
        createdAt,
        updatedAt,
        isDeleted,
        isArchived,
        archivedAt,
        completedAt,
        isRecurring,
        parentRecurrenceId,
        recurrenceInstanceId,
        recurrenceEndDate,
        recurrencePattern
      `,
      taskActivities: `
        id,
        taskId,
        createdAt
      `
    })

    this.version(5).stores({
      tasks: `
        id,
        parentTaskId,
        taskLevel,
        status,
        priority,
        dueDate,
        dueTime,
        createdAt,
        updatedAt,
        isDeleted,
        isArchived,
        archivedAt,
        completedAt,
        isRecurring,
        parentRecurrenceId,
        recurrenceInstanceId,
        recurrenceEndDate,
        recurrencePattern
      `,
      taskActivities: `
        id,
        taskId,
        createdAt
      `
    })
  }
}

export const localTaskManagerDb = new TaskManagerDatabase()
export const taskManagerDb = createStorageDatabase<{ tasks: Task; taskActivities: TaskActivity }>(localTaskManagerDb, {
  tasks: { name: 'Tasks', fields: {
    id: 'text', parentTaskId: 'text', taskLevel: 'integer', title: 'text', description: 'text',
    status: 'text', priority: 'text', dueDate: 'text', dueTime: 'text', createdAt: 'text', updatedAt: 'text',
    isDeleted: 'boolean', isArchived: 'boolean', archivedAt: 'text', completedAt: 'text', isRecurring: 'boolean',
    recurrencePattern: 'json', recurrenceEndDate: 'text', parentRecurrenceId: 'text', recurrenceInstanceId: 'text',
    sync: 'boolean', userId: 'text',
  } },
  taskActivities: { name: 'TaskActivities', fields: { id: 'text', taskId: 'text', activity: 'text', notes: 'text', createdAt: 'text' } },
})