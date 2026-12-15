/**
 * User Settings Service
 * Keeps guest preferences local and key-authenticated preferences in QuillDB.
 */

import { readSettings, writeSettings } from '../persistence/preferences'
import { useStorageState } from '../persistence/runtime'

export type PrimaryColor = 
  | 'dark' | 'gray' | 'red' | 'pink' | 'grape' | 'violet' 
  | 'indigo' | 'blue' | 'cyan' | 'teal' | 'green' | 'lime' 
  | 'yellow' | 'orange'

export const PRIMARY_COLORS: { value: PrimaryColor; label: string; color: string }[] = [
  { value: 'dark', label: 'Dark', color: '#2e2e2e' },
  { value: 'gray', label: 'Gray', color: '#868e96' },
  { value: 'red', label: 'Red', color: '#fa5252' },
  { value: 'pink', label: 'Pink', color: '#e64980' },
  { value: 'grape', label: 'Grape', color: '#be4bdb' },
  { value: 'violet', label: 'Violet', color: '#7950f2' },
  { value: 'indigo', label: 'Indigo', color: '#4c6ef5' },
  { value: 'blue', label: 'Blue', color: '#228be6' },
  { value: 'cyan', label: 'Cyan', color: '#15aabf' },
  { value: 'teal', label: 'Teal', color: '#12b886' },
  { value: 'green', label: 'Green', color: '#40c057' },
  { value: 'lime', label: 'Lime', color: '#82c91e' },
  { value: 'yellow', label: 'Yellow', color: '#fab005' },
  { value: 'orange', label: 'Orange', color: '#fd7e14' },
]

export interface ModuleVisibility {
  enabled: boolean
}

export interface UserSettings {
  syncEnabled: boolean
  taskManager: {
    defaultItemsPerPage: number
    notificationCheckInterval: number // in minutes
    enableDueDateNotifications: boolean
    archiveRetentionDays: number // days before auto-deletion
    completedArchiveDays: number // days before completed tasks are archived
  }
  financeGoals: {
    defaultItemsPerPage: number
  }
  modules: {
    taskManager: ModuleVisibility
    stickyNotes: ModuleVisibility
    notes: ModuleVisibility
    knowledge: ModuleVisibility
    sip: ModuleVisibility
    loan: ModuleVisibility
    personalFinance: ModuleVisibility
    financeGoals: ModuleVisibility
  }
  appearance: {
    primaryColor: PrimaryColor
  }
}

const defaultSettings: UserSettings = {
  syncEnabled: false,
  taskManager: {
    defaultItemsPerPage: 5,
    notificationCheckInterval: 1, // Default: check every 1 minute
    enableDueDateNotifications: false,
    archiveRetentionDays: 90, // Default: 90 days retention
    completedArchiveDays: 90, // Default: 90 days before archive
  },
  financeGoals: {
    defaultItemsPerPage: 5,
  },
  modules: {
    taskManager: { enabled: true },
    stickyNotes: { enabled: true },
    notes: { enabled: true },
    knowledge: { enabled: false }, // Coming soon
    sip: { enabled: false }, // Coming soon
    loan: { enabled: false }, // Coming soon
    personalFinance: { enabled: true },
    financeGoals: { enabled: true },
  },
  appearance: {
    primaryColor: 'blue',
  },
}

export function getUserSettings(): UserSettings {
  const defaults = structuredClone(defaultSettings)
  try {
    const status = useStorageState.getState().status
    if (status === 'guest' || status === 'initializing') defaults.syncEnabled = localStorage.getItem('appz_sync_enabled') === 'true'
    const stored = readSettings()
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<UserSettings>
      return {
        ...defaults,
        ...parsed,
        taskManager: {
          ...defaults.taskManager,
          ...parsed.taskManager,
        },
        financeGoals: {
          ...defaults.financeGoals,
          ...parsed.financeGoals,
        },
        modules: {
          ...defaults.modules,
          ...parsed.modules,
        },
        appearance: {
          ...defaults.appearance,
          ...parsed.appearance,
        },
      }
    }
  } catch (error) {
    console.error('Failed to load user settings:', error)
  }
  return defaults
}

export async function setUserSettings(settings: Partial<UserSettings>): Promise<void> {
    const current = getUserSettings()
    const updated: UserSettings = {
      syncEnabled: settings.syncEnabled ?? current.syncEnabled,
      taskManager: {
        ...current.taskManager,
        ...settings.taskManager,
      },
      financeGoals: {
        ...current.financeGoals,
        ...settings.financeGoals,
      },
      modules: {
        ...current.modules,
        ...settings.modules,
      },
      appearance: {
        ...current.appearance,
        ...settings.appearance,
      },
    }
    await writeSettings(JSON.stringify(updated))
}

export async function resetUserSettings(): Promise<void> {
  await writeSettings(JSON.stringify(defaultSettings))
}

export function getTaskManagerItemsPerPage(): number {
  return getUserSettings().taskManager.defaultItemsPerPage
}

export async function setTaskManagerItemsPerPage(value: number): Promise<void> {
  const current = getUserSettings()
  current.taskManager.defaultItemsPerPage = value
  await writeSettings(JSON.stringify(current))
}

export function getNotificationCheckInterval(): number {
  return getUserSettings().taskManager.notificationCheckInterval
}

export async function setNotificationCheckInterval(value: number): Promise<void> {
  const current = getUserSettings()
  current.taskManager.notificationCheckInterval = value
  await writeSettings(JSON.stringify(current))
}

export function getEnableDueDateNotifications(): boolean {
  return getUserSettings().taskManager.enableDueDateNotifications
}

export async function setEnableDueDateNotifications(value: boolean): Promise<void> {
  const current = getUserSettings()
  current.taskManager.enableDueDateNotifications = value
  await writeSettings(JSON.stringify(current))
}

export function getArchiveRetentionDays(): number {
  return getUserSettings().taskManager.archiveRetentionDays
}

export async function setArchiveRetentionDays(value: number): Promise<void> {
  const current = getUserSettings()
  current.taskManager.archiveRetentionDays = value
  await writeSettings(JSON.stringify(current))
}

export function getCompletedArchiveDays(): number {
  return getUserSettings().taskManager.completedArchiveDays
}

export async function setCompletedArchiveDays(value: number): Promise<void> {
  const current = getUserSettings()
  current.taskManager.completedArchiveDays = value
  await writeSettings(JSON.stringify(current))
}

export type ModuleId = 'taskManager' | 'stickyNotes' | 'notes' | 'knowledge' | 'sip' | 'loan' | 'personalFinance' | 'financeGoals'

export function getModuleVisibility(moduleId: ModuleId): boolean {
  return getUserSettings().modules[moduleId].enabled
}

export async function setModuleVisibility(moduleId: ModuleId, enabled: boolean): Promise<void> {
  const current = getUserSettings()
  current.modules[moduleId].enabled = enabled
  await writeSettings(JSON.stringify(current))
}

export function getAllModuleVisibility(): UserSettings['modules'] {
  return getUserSettings().modules
}

export async function setAllModuleVisibility(modules: UserSettings['modules']): Promise<void> {
  const current = getUserSettings()
  current.modules = modules
  await writeSettings(JSON.stringify(current))
}

export function getPrimaryColor(): PrimaryColor {
  return getUserSettings().appearance.primaryColor
}

export async function setPrimaryColor(color: PrimaryColor): Promise<void> {
  const current = getUserSettings()
  current.appearance.primaryColor = color
  await writeSettings(JSON.stringify(current))
}

export function getFinanceGoalsItemsPerPage(): number {
  return getUserSettings().financeGoals.defaultItemsPerPage
}

export async function setFinanceGoalsItemsPerPage(value: number): Promise<void> {
  const current = getUserSettings()
  current.financeGoals.defaultItemsPerPage = value
  await writeSettings(JSON.stringify(current))
}
