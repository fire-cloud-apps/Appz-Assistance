import { RouterProvider } from 'react-router-dom'
import { MantineProvider, ColorSchemeScript } from '@mantine/core'
import { Notifications } from '@mantine/notifications'
import { QueryClientProvider } from '@tanstack/react-query'
import { Auth0Provider } from '@auth0/auth0-react'
import { createAppTheme } from './core/theme/appTheme'
import { router } from './routes'
import { authConfig } from './core/auth/authConfig'
import { getPrimaryColor, PrimaryColor } from './core/services/userSettingsService'
import { queryClient } from './core/services/queryClient'
import { useState, useEffect } from 'react'
import { PersistenceGate } from './core/persistence/PersistenceGate'
import { registerStorageCleanup, registerStorageInitializer, useStorageState } from './core/persistence/runtime'
import { initializeSchema } from './core/persistence/storage'
import { clearRemotePreferences, hydratePreferences, restoreGuestAppearance } from './core/persistence/preferences'
import { useFinanceGoalStore } from './modules/finance-goal/presentation/store/useFinanceGoalStore'
import { useTaskStore } from './modules/task_manager/presentation/hooks/useTaskStore'
import { useNoteStore } from './modules/notes/presentation/hooks/useNoteStore'
import { useBreakTimerStore } from './modules/break_timer/presentation/hooks/useBreakTimerStore'

registerStorageInitializer(async client => {
  await initializeSchema(client)
  await hydratePreferences(client)
})
registerStorageCleanup(restoreGuestAppearance)

useStorageState.subscribe((state, previous) => {
  if (state.identity !== previous.identity) {
    void queryClient.cancelQueries()
    queryClient.clear()
    useFinanceGoalStore.setState(useFinanceGoalStore.getInitialState(), true)
    useTaskStore.getState().reset()
    useNoteStore.setState(useNoteStore.getInitialState(), true)
    useBreakTimerStore.setState(useBreakTimerStore.getInitialState(), true)
    clearRemotePreferences()
  } else if (state.revision !== previous.revision) {
    void queryClient.invalidateQueries()
  }
})

function App() {
  const [primaryColor, setPrimaryColor] = useState<PrimaryColor>('blue')
  const storageStatus = useStorageState(state => state.status)

  useEffect(() => {
    setPrimaryColor(getPrimaryColor())
  }, [storageStatus])

  useEffect(() => {
    const handleStorageChange = () => {
      setPrimaryColor(getPrimaryColor())
    }
    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  const authorizationParams = {
    redirect_uri: authConfig.redirectUri,
    scope: authConfig.scope,
  }

  return (
    <>
      <ColorSchemeScript defaultColorScheme="auto" />
      <QueryClientProvider client={queryClient}>
        <Auth0Provider
          domain={authConfig.domain}
          clientId={authConfig.clientId}
          authorizationParams={authorizationParams}
        >
          <MantineProvider theme={createAppTheme(primaryColor)} defaultColorScheme="auto">
            <Notifications
              position="top-right"
              autoClose={4000}
              limit={5}
              zIndex={1000}
            />
            <PersistenceGate><RouterProvider router={router} /></PersistenceGate>
          </MantineProvider>
        </Auth0Provider>
      </QueryClientProvider>
    </>
  )
}

export default App
