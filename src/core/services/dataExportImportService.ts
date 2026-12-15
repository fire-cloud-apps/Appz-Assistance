import { taskManagerDb } from '../database/taskManagerDatabase'
import { notesDb } from '../../modules/notes/data/datasources/notesDatabase'
import { financeDb } from '../../modules/finance-goal/data/datasources/FinanceGoalDatabase'
import { exportStickyData, importStickyData } from '../../modules/sticky_notes/data/stickyRepository'
import { activeClient } from '../persistence/runtime'

export type ExportModule = 'tasks' | 'stickyNotes' | 'notes' | 'financeGoals'

export interface ExportData {
  module: ExportModule
  exportedAt: string
  version: number
  data: unknown
}

export interface TaskExportData {
  tasks: unknown[]
  taskActivities: unknown[]
}

export interface NoteExportData {
  notes: unknown[]
  folders: unknown[]
}

export interface FinanceGoalsExportData {
  goals: unknown[]
  portfolios: unknown[]
  sips: unknown[]
  investors: unknown[]
}

export async function exportModuleData(module: ExportModule): Promise<ExportData> {
  const exportedAt = new Date().toISOString()
  
  switch (module) {
    case 'stickyNotes':
      return { module, exportedAt, version: 1, data: await exportStickyData() }
    case 'tasks': {
      const tasks = await taskManagerDb.tasks.toArray()
      const activities = await taskManagerDb.taskActivities.toArray()
      return {
        module,
        exportedAt,
        version: 1,
        data: { tasks, taskActivities: activities } as TaskExportData,
      }
    }
    case 'notes': {
      const notes = await notesDb.notes.toArray()
      const folders = await notesDb.folders.toArray()
      return {
        module,
        exportedAt,
        version: 1,
        data: { notes, folders } as NoteExportData,
      }
    }
    case 'financeGoals': {
      const goals = await financeDb.goals.toArray()
      const portfolios = await financeDb.portfolios.toArray()
      const sips = await financeDb.sip.toArray()
      const investors = await financeDb.investors.toArray()
      return {
        module,
        exportedAt,
        version: 1,
        data: { goals, portfolios, sips, investors } as FinanceGoalsExportData,
      }
    }
    default:
      throw new Error(`Unknown module: ${module}`)
  }
}

export function downloadExportData(data: ExportData): void {
  const filename = `${data.module}_export_${new Date().toISOString().split('T')[0]}.json`
  const jsonString = JSON.stringify(data, null, 2)
  const blob = new Blob([jsonString], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export async function importModuleData(file: File): Promise<{ success: boolean; message: string; count?: number }> {
  try {
    const text = await file.text()
    const data = JSON.parse(text) as ExportData
    
    if (!data.module || !data.data || !data.exportedAt) {
      return { success: false, message: 'Invalid file format. Missing required fields.' }
    }

    switch (data.module) {
      case 'stickyNotes': {
        if (data.version !== 1) return { success: false, message: 'Unsupported Sticky Notes backup version.' }
        const count = await importStickyData(data.data)
        return { success: true, message: `Imported ${count} sticky notes. Existing notes were left unchanged.`, count }
      }
      case 'tasks':
        return importTasks(data.data as TaskExportData)
      case 'notes':
        return importNotes(data.data as NoteExportData)
      case 'financeGoals':
        return importFinanceGoals(data.data as FinanceGoalsExportData)
      default:
        return { success: false, message: `Unknown module: ${data.module}` }
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { success: false, message: 'Invalid JSON file.' }
    }
    return { success: false, message: `Import failed: ${error instanceof Error ? error.message : 'Unknown error'}` }
  }
}

async function importTasks(data: TaskExportData): Promise<{ success: boolean; message: string; count?: number }> {
  if (!Array.isArray(data.tasks)) {
    return { success: false, message: 'Invalid tasks data format.' }
  }

  let importedCount = 0
  
  await taskManagerDb.transaction('rw', taskManagerDb.tasks, taskManagerDb.taskActivities, async (taskManagerDb) => {
    for (const task of data.tasks) {
      try {
        const existingTask = await taskManagerDb.tasks.get((task as { id: string }).id)
        if (!existingTask) {
          await taskManagerDb.tasks.add(task as never)
          importedCount++
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import task:', e)
      }
    }

    if (Array.isArray(data.taskActivities)) {
      for (const activity of data.taskActivities) {
        try {
          const existingActivity = await taskManagerDb.taskActivities.get((activity as { id: string }).id)
          if (!existingActivity) {
            await taskManagerDb.taskActivities.add(activity as never)
          }
        } catch (e) {
          if (activeClient()) throw e
          console.warn('Failed to import task activity:', e)
        }
      }
    }
  })

  return { success: true, message: `Successfully imported ${importedCount} tasks.`, count: importedCount }
}

async function importNotes(data: NoteExportData): Promise<{ success: boolean; message: string; count?: number }> {
  if (!Array.isArray(data.notes) || !Array.isArray(data.folders)) {
    return { success: false, message: 'Invalid notes data format.' }
  }

  let importedCount = 0
  
  await notesDb.transaction('rw', notesDb.notes, notesDb.folders, async (notesDb) => {
    for (const folder of data.folders) {
      try {
        const existingFolder = await notesDb.folders.get((folder as { id: string }).id)
        if (!existingFolder) {
          await notesDb.folders.add(folder as never)
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import folder:', e)
      }
    }

    for (const note of data.notes) {
      try {
        const existingNote = await notesDb.notes.get((note as { id: string }).id)
        if (!existingNote) {
          await notesDb.notes.add(note as never)
          importedCount++
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import note:', e)
      }
    }
  })

  return { success: true, message: `Successfully imported ${importedCount} notes.`, count: importedCount }
}

async function importFinanceGoals(data: FinanceGoalsExportData): Promise<{ success: boolean; message: string; count?: number }> {
  if (!Array.isArray(data.goals) || !Array.isArray(data.portfolios) || !Array.isArray(data.sips) || !Array.isArray(data.investors)) {
    return { success: false, message: 'Invalid finance goals data format.' }
  }

  let importedCount = 0

  await financeDb.transaction('rw', financeDb.investors, financeDb.portfolios, financeDb.sip, financeDb.goals, async (financeDb) => {
    for (const investor of data.investors) {
      try {
        const existingInvestor = await financeDb.investors.get((investor as { id: string }).id)
        if (!existingInvestor) {
          await financeDb.investors.add(investor as never)
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import investor:', e)
      }
    }

    for (const portfolio of data.portfolios) {
      try {
        const existingPortfolio = await financeDb.portfolios.get((portfolio as { id: string }).id)
        if (!existingPortfolio) {
          await financeDb.portfolios.add(portfolio as never)
          importedCount++
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import portfolio:', e)
      }
    }

    for (const sip of data.sips) {
      try {
        const existingSip = await financeDb.sip.get((sip as { id: string }).id)
        if (!existingSip) {
          await financeDb.sip.add(sip as never)
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import SIP:', e)
      }
    }

    for (const goal of data.goals) {
      try {
        const existingGoal = await financeDb.goals.get((goal as { id: string }).id)
        if (!existingGoal) {
          await financeDb.goals.add(goal as never)
        }
      } catch (e) {
        if (activeClient()) throw e
        console.warn('Failed to import goal:', e)
      }
    }
  })

  return { success: true, message: `Successfully imported ${importedCount} portfolios.`, count: importedCount }
}
