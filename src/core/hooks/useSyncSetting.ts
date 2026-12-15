import { useCallback, useEffect, useState } from 'react'
import { notifications } from '@mantine/notifications'
import { getUserSettings, setUserSettings } from '../services/userSettingsService'

const readInitialValue = () => {
  if (typeof window === 'undefined') return false
  return getUserSettings().syncEnabled
}

export function useSyncSetting() {
  const [syncEnabled, setValue] = useState<boolean>(readInitialValue)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const refresh = () => setValue(readInitialValue())
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  const setSyncEnabled = useCallback(async (value: boolean) => {
    await setUserSettings({ syncEnabled: value })
    setValue(value)
  }, [])
  const toggleSync = useCallback(() => {
    void setSyncEnabled(!syncEnabled).catch(reason => {
      notifications.show({ color: 'red', title: 'Sync setting was not saved', message: reason instanceof Error ? reason.message : 'Storage operation failed.' })
    })
  }, [setSyncEnabled, syncEnabled])

  return {
    syncEnabled,
    setSyncEnabled,
    toggleSync,
  }
}
