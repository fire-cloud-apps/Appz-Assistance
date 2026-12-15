/**
 * Main layout component wrapping all routes
 * Ref: routes/index.tsx
 */
import {
  AppShell,
  Center,
  Loader,
  useMantineColorScheme,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { AppZHeader } from './AppZHeader'
import { ModuleMenu } from './ModuleMenu'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useTaskNotifications } from '../hooks/useTaskNotifications'
import { useEffect, useMemo } from 'react'
import { archiveCleanupService } from '../../modules/task_manager/data/repositories/archiveCleanupService'
import { useAuth0 } from '@auth0/auth0-react'
import { AuthScreen } from '../auth/AuthScreen'
import { useSyncSetting } from '../hooks/useSyncSetting'
import { useBreakTimer } from '../../modules/break_timer/presentation/hooks/useBreakTimer'
import { AboutModal } from '../components/AboutModal'
import { getModuleVisibility } from './userSettingsService'
import { NotesFolderNavigation } from '../../modules/notes/presentation/components/NotesFolderNavigation'
import { GlobalSearchControl } from '../components/GlobalSearchControl'
import { taskSearchModule } from '../../modules/task_manager/data/globalSearch'
import { notesSearchModule } from '../../modules/notes/data/globalSearch'
import { financeSearchModule } from '../../modules/finance-goal/data/globalSearch'
import { stickySearchModule } from '../../modules/sticky_notes/data/globalSearch'
import { useStickyMaintenance } from '../../modules/sticky_notes/presentation/useStickyMaintenance'
import { StickyFloatingPanel } from '../../modules/sticky_notes/presentation/StickyFloatingPanel'
import { useStorageState } from '../persistence/runtime'
import { saveColorScheme } from '../persistence/preferences'
import { notifications } from '@mantine/notifications'

const hasAuthCallbackParams = () => {
  if (typeof window === 'undefined') return false

  const search = window.location.search
  const hasCode = /[?&](?:connect_)?code=/.test(search)
  const hasError = /[?&]error=/.test(search)
  const hasState = /[?&]state=/.test(search)

  return (hasCode || hasError) && hasState
}

export function MainLayout() {
  const { colorScheme, toggleColorScheme: toggleLocalColorScheme } = useMantineColorScheme()
  const toggleColorScheme = () => {
    void saveColorScheme(colorScheme === 'dark' ? 'light' : 'dark').then(() => toggleLocalColorScheme())
      .catch(reason => notifications.show({ color: 'red', title: 'Theme was not saved', message: reason instanceof Error ? reason.message : 'Storage failed.' }))
  }
  const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] = useDisclosure(false)
  const [desktopOpened, { toggle: toggleDesktop }] = useDisclosure(true)
  const [aboutModalOpened, { open: openAboutModal, close: closeAboutModal }] = useDisclosure(false);
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, isLoading, loginWithRedirect, error } = useAuth0()
  const { syncEnabled } = useSyncSetting()
  const keyAuthenticated = useStorageState(state => state.status === 'remote')
  const isHandlingAuthCallback = hasAuthCallbackParams()

  // Break Timer - for starting timer from header
  const { isTimerRunning, timeRemaining, startTimer, pauseTimer, stopTimer } = useBreakTimer();

  // Initialize task notifications (must always be called)
  useTaskNotifications()
  useStickyMaintenance()

  // Initialize archive cleanup service
  useEffect(() => {
    archiveCleanupService.startCleanupJob()

    return () => {
      archiveCleanupService.stopCleanupJob()
    }
  }, [])

  const allModuleGroups = [
    {
      id: 'productivity',
      label: 'Productivity',
      modules: [
        {
          id: 'task-manager',
          label: 'Task Manager',
          icon: '📋',
          path: '/tasks/dashboard',
          disabled: false,
          children: [
            { id: 'task-dashboard', label: 'Task Dashboard', path: '/tasks/dashboard', icon: 'lucide:layout-dashboard' },
            { id: 'task-all', label: 'All Tasks', path: '/tasks/all', icon: 'lucide:list-checks' },
            { id: 'task-groups', label: 'Group Tasks', path: '/tasks/groups', icon: 'lucide:layers' },
            { id: 'task-kanban', label: 'Kanban Board', path: '/tasks/kanban', icon: 'lucide:columns-3' },
            { id: 'task-archive', label: 'Archive Tasks', path: '/tasks/archive', icon: 'lucide:archive' },
          ],
        },
        {
          id: 'sticky-notes',
          label: 'Sticky Notes',
          icon: '📌',
          path: '/sticky-notes',
          disabled: false,
          children: [
            { id: 'sticky-all', label: 'All Notes', path: '/sticky-notes', icon: 'lucide:sticky-note' },
            { id: 'sticky-reminders', label: 'Reminders', path: '/sticky-notes/reminders', icon: 'lucide:bell' },
            { id: 'sticky-favorites', label: 'Favorites', path: '/sticky-notes/favorites', icon: 'lucide:star' },
            { id: 'sticky-archive', label: 'Archive', path: '/sticky-notes/archive', icon: 'lucide:archive' },
            { id: 'sticky-trash', label: 'Trash', path: '/sticky-notes/trash', icon: 'lucide:trash' },
          ],
        },
        {
          id: 'notes',
          label: 'Notes',
          icon: '📝',
          path: '/notes',
          disabled: false,
          children: [
            { id: 'notes-dashboard', label: 'Dashboard', path: '/notes', icon: 'lucide:layout-dashboard' },
            { id: 'notes-favorites', label: 'Favorites', path: '/notes/favorites', icon: 'lucide:star' },
            { id: 'notes-pinned', label: 'Pinned Notes', path: '/notes/pinned', icon: 'lucide:pin' },
            { id: 'notes-trash', label: 'Trash', path: '/notes/trash', icon: 'lucide:trash' },
          ],
        },
        { id: 'knowledge', label: 'Knowledge Base', icon: '📚', path: '/knowledge', disabled: true },
      ],
    },
    {
      id: 'tools',
      label: 'Tools',
      modules: [
        { id: 'sip', label: 'SIP', icon: '🧮', path: '/sip', disabled: true },
        { id: 'loan', label: 'Loan', icon: '🏦', path: '/loan', disabled: true },
      ],
    },
    {
      id: 'finance',
      label: 'Finance',
      modules: [
        {
          id: 'financial-goals',
          label: 'Finance Goals',
          icon: '🎯',
          path: '/finance/dashboard',
          disabled: false,
          children: [
            { id: 'finance-dashboard', label: 'Dashboard', path: '/finance/dashboard', icon: 'lucide:layout-dashboard' },
            { id: 'finance-portfolio', label: 'Portfolio', path: '/finance/portfolio', icon: 'lucide:pie-chart' },
            { id: 'finance-sip', label: 'SIP', path: '/finance/sip', icon: 'lucide:repeat' },
            { id: 'finance-goals', label: 'Goals', path: '/finance/goals', icon: 'lucide:target' },
            { id: 'finance-investors', label: 'Investors', path: '/finance/investors', icon: 'lucide:users' },
          ],
        },
      ],
    },
  ]

  const moduleGroups = useMemo(() => {
    return allModuleGroups
      .map((group) => ({
        ...group,
        modules: group.modules.filter((module) => {
          const moduleIdMap: Record<string, 'taskManager' | 'stickyNotes' | 'notes' | 'knowledge' | 'sip' | 'loan' | 'financeGoals'> = {
            'task-manager': 'taskManager',
            'sticky-notes': 'stickyNotes',
            'notes': 'notes',
            'knowledge': 'knowledge',
            'sip': 'sip',
            'loan': 'loan',
            'financial-goals': 'financeGoals',
          }
          const settingKey = moduleIdMap[module.id]
          if (settingKey) {
            return getModuleVisibility(settingKey)
          }
          return !module.disabled
        }),
      }))
      .filter((group) => group.modules.length > 0)
  }, [])

  const modules = moduleGroups.flatMap((group) => group.modules)

  // Check auth state for rendering after hook declarations to keep hook order stable
  const showAuthLoading = isLoading || isHandlingAuthCallback
  const showAuthScreen = syncEnabled && !isLoading && !isAuthenticated && !keyAuthenticated

  if (showAuthLoading) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )
  }

  if (showAuthScreen) {
    return (
      <AuthScreen
        onLogin={() =>
          loginWithRedirect({
            appState: {
              returnTo: location.pathname,
            },
          })
        }
        errorMessage={error?.message}
      />
    )
  }

  const activePath = location.pathname
  const activeModule =
    activePath === '/home'
      ? 'dashboard'
      : activePath === '/' || activePath.startsWith('/tasks') || activePath.startsWith('/task')
      ? 'task-manager'
      : activePath.startsWith('/notes')
        ? 'notes'
        : activePath.startsWith('/finance')
          ? 'financial-goals'
          : activePath.startsWith('/financial-goals')
            ? 'financial-goals'
            : modules.find((module) => activePath.startsWith(module.path))?.id || 'task-manager'

  const handleModuleClick = (_moduleId: string, path: string, disabled?: boolean) => {
    if (disabled) return
    closeMobile()
    navigate(path)
  }

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{
        width: 280,
        breakpoint: 'sm',
        collapsed: { mobile: !mobileOpened, desktop: !desktopOpened },
      }}
      padding={{ base: 'xs', sm: 'md' }}
    >
      <AppShell.Header>
        <AppZHeader
          mobileOpened={mobileOpened}
          desktopOpened={desktopOpened}
          toggleMobile={toggleMobile}
          toggleDesktop={toggleDesktop}
          toggleColorScheme={toggleColorScheme}
          colorScheme={colorScheme === 'auto' ? 'light' : colorScheme}
          onStartBreakTimer={startTimer}
          onPauseBreakTimer={pauseTimer}
          onStopBreakTimer={stopTimer}
          isBreakTimerRunning={isTimerRunning}
          breakTimerTimeRemaining={timeRemaining}
          onAboutClick={openAboutModal}
          searchControl={
            <GlobalSearchControl
              modules={[taskSearchModule, stickySearchModule, notesSearchModule, financeSearchModule].filter(
                searchModule => modules.some(module => module.id === searchModule.id && !module.disabled)
              )}
              defaultModuleId={activeModule}
              onSelect={item => {
                closeMobile()
                navigate(item.path)
              }}
            />
          }
        />
      </AppShell.Header>

      <AppShell.Navbar id="module-navigation" aria-label="Module navigation" p="xs">
        <ModuleMenu
          moduleGroups={moduleGroups}
          activeModule={activeModule}
          activePath={activePath}
          onModuleClick={handleModuleClick}
          childContent={{
            'notes-dashboard': (
              <NotesFolderNavigation
                activePath={activePath}
                onSelect={(path) => handleModuleClick('notes', path)}
              />
            ),
          }}
        />
      </AppShell.Navbar>

      <AppShell.Main style={{ minWidth: 0 }}>
        <Outlet />
      </AppShell.Main>

      <StickyFloatingPanel />
      <AboutModal opened={aboutModalOpened} onClose={closeAboutModal} />
    </AppShell>
  )
}
