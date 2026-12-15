import {
  Group,
  ActionIcon,
  Text,
  Flex,
  Image,
  Avatar,
  Menu,
  Stack,
  UnstyledButton,
  Tooltip,
  Badge,
  Box,
  Burger,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Icon } from '@iconify/react'
import { useNavigate } from 'react-router-dom'
import { useState, type ReactNode } from 'react'
import { version as appVersion } from '../../../package.json'
import logo from '../../img/appz-logo.png'
import appConfig from '../config/appConfig.json'
import { NotificationBell } from '../components/NotificationBell'
import { useAuth0 } from '@auth0/auth0-react'
import { useAuthUser } from '../auth/useAuthUser'
import { useApiAccessToken } from '../auth/useApiAccessToken'
import { useSyncSetting } from '../hooks/useSyncSetting'
import { ApiError, createApiClient } from './apiClient'
import styles from './AppZHeader.module.css'
import { KeyLoginModal } from '../persistence/PersistenceControls'
import { disconnectStorage, useStorageState } from '../persistence/runtime'

interface AppZHeaderProps {
  mobileOpened: boolean
  desktopOpened: boolean
  toggleMobile: () => void
  toggleDesktop: () => void
  toggleColorScheme: () => void
  colorScheme: 'light' | 'dark' | 'auto'
  onStartBreakTimer?: () => void
  onStopBreakTimer?: () => void
  onPauseBreakTimer?: () => void
  isBreakTimerRunning?: boolean
  breakTimerTimeRemaining?: number
  onAboutClick?: () => void
  searchControl?: ReactNode
}

export function AppZHeader({
  mobileOpened,
  desktopOpened,
  toggleMobile,
  toggleDesktop,
  toggleColorScheme,
  colorScheme,
  onStartBreakTimer,
  onStopBreakTimer,
  onPauseBreakTimer,
  isBreakTimerRunning = false,
  breakTimerTimeRemaining = 0,
  onAboutClick,
  searchControl,
}: AppZHeaderProps) {
  const navigate = useNavigate()
  const { logout, isAuthenticated, loginWithRedirect } = useAuth0()
  const { profile } = useAuthUser()
  const { getApiAccessToken, hasApiAudience } = useApiAccessToken()
  const { syncEnabled, toggleSync } = useSyncSetting()
  const [isTestingApi, setIsTestingApi] = useState(false)
  const [keyLoginOpened, setKeyLoginOpened] = useState(false)
  const storageStatus = useStorageState(state => state.status)
  const storageDatabase = useStorageState(state => state.connection.database)

  const displayName = isAuthenticated ? profile?.name ?? 'User' : storageStatus === 'remote' ? 'Key user' : 'Guest'
  const displayEmail = isAuthenticated ? profile?.email ?? 'No email' : storageStatus === 'remote' ? storageDatabase : 'Not logged in'
  const displayRole = isAuthenticated ? profile?.roles?.[0] : undefined

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const handleLogoClick = () => {
    if (window.innerWidth < 768) {
      toggleMobile()
    } else {
      toggleDesktop()
    }
  }

  const handleLogin = () =>
    loginWithRedirect({
      appState: {
        returnTo: window.location.pathname,
      },
    })

  const formatTokenPreview = (token: string) => {
    if (token.length <= 18) return token
    return `${token.slice(0, 12)}...${token.slice(-6)}`
  }

  const formatApiResponse = (value: unknown) => {
    if (typeof value === 'string') return value

    try {
      return JSON.stringify(value)
    } catch {
      return 'Received a non-serializable response.'
    }
  }

  const handleApiHealthCheck = async () => {
    if (isTestingApi) return

    setIsTestingApi(true)
    notifications.show({
      title: 'API Health Check',
      message: 'Requesting Auth0 access token and calling /health-check...',
      color: 'blue',
      autoClose: 2500,
    })

    try {
      const token = await getApiAccessToken()
      const apiClient = createApiClient(() => Promise.resolve(token))
      const response = await apiClient.get<unknown>('/health-check')

      notifications.show({
        title: 'API Health Check Succeeded',
        message: `Bearer token ${formatTokenPreview(token)} sent successfully. Response: ${formatApiResponse(response)}`,
        color: 'green',
        autoClose: 10000,
      })
    } catch (error) {
      const message =
        error instanceof ApiError
          ? `Request failed with ${error.status} ${error.statusText}. Response: ${formatApiResponse(error.responseBody)}`
          : error instanceof Error
            ? error.message
            : 'The API health-check request failed.'

      notifications.show({
        title: 'API Health Check Failed',
        message,
        color: 'red',
        autoClose: 10000,
      })
    } finally {
      setIsTestingApi(false)
    }
  }

  return (
    <Group h="100%" px={{ base: 'xs', sm: 'md' }} gap="xs" justify="space-between" wrap="nowrap">
      <Group gap="xs" h="100%" wrap="nowrap">
        <Burger
          opened={mobileOpened}
          onClick={toggleMobile}
          hiddenFrom="sm"
          size="sm"
          w={44}
          h={44}
          aria-label={mobileOpened ? 'Close navigation' : 'Open navigation'}
          aria-expanded={mobileOpened}
          aria-controls="module-navigation"
        />
        <Burger
          opened={desktopOpened}
          onClick={toggleDesktop}
          visibleFrom="sm"
          size="sm"
          w={44}
          h={44}
          aria-label={desktopOpened ? 'Collapse navigation' : 'Expand navigation'}
          aria-expanded={desktopOpened}
          aria-controls="module-navigation"
        />
        <Flex align="center" gap="xs">
          <UnstyledButton aria-label="Toggle navigation" onClick={handleLogoClick} className={styles.logoButton}>
            <Group gap="xs" wrap="nowrap">
              <Image src={logo} h={32} w={32} fit="contain" alt="AppZ Logo" className={styles.logoImage} />
              <Stack gap={0}>
                <Text fw={700} size="xl" visibleFrom="sm">
                  {appConfig.app.name}
                </Text>
                <Text fw={700} size="lg" hiddenFrom="sm">
                  {appConfig.app.name}
                </Text>
                <Text c="dimmed" size="xs" visibleFrom="sm">
                  {appConfig.app.tagline} {appVersion}
                </Text>
              </Stack>
            </Group>
          </UnstyledButton>
        </Flex>
      </Group>

      {searchControl}

      <Group gap="xs" wrap="nowrap">
        <NotificationBell />

        {/* Break Timer - Appears when running, shows time on hover */}
        {isBreakTimerRunning && (
          <Tooltip
            label={formatTime(breakTimerTimeRemaining)}
            withArrow
            position="bottom"
            arrowSize={10}
            arrowOffset={15}
          >
            <ActionIcon
              component="button"
              variant="light"
              color="blue"
              size="lg"
              aria-label="Break Timer Running"
              style={{
                animation: 'pulse 2s infinite',
                position: 'relative',
              }}
            >
              <Icon icon="tabler:coffee" width={22} />
              {/* Pulsing dot indicator */}
              <Box
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: 'var(--mantine-color-blue-filled)',
                  animation: 'ping 1s cubic-bezier(0, 0, 0.2, 1) infinite',
                }}
              />
            </ActionIcon>
          </Tooltip>
        )}

        <Menu
          width={280}
          position="bottom-end"
          withArrow
          shadow="md"
          withinPortal
        >
          <Menu.Target>
            <UnstyledButton aria-label="User profile menu">
              <Group gap="xs">
                {isAuthenticated ? (
                  <Avatar src={profile?.image} radius="xl" size={32} name={displayName} />
                ) : (
                  <Avatar radius="xl" size={32} color="gray">
                    <Icon icon="tabler:user" width={20} />
                  </Avatar>
                )}
                <Stack gap={0} visibleFrom="sm">
                  <Text size="sm" fw={600} lineClamp={1}>
                    {displayName}
                  </Text>
                  <Text size="xs" c="dimmed" lineClamp={1}>
                    {displayEmail}
                  </Text>
                </Stack>
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown
            style={{
              zIndex: 1000,
              maxHeight: '80vh',
              overflowY: 'auto',
            }}
          >
            <Stack gap={2} px="sm" py="xs">
              <Text size="sm" fw={600} lineClamp={1}>
                {displayName}
              </Text>
              <Text size="xs" c="dimmed" lineClamp={1}>
                {displayEmail}
              </Text>
              {displayRole && (
                <Text size="xs" c="dimmed" lineClamp={1}>
                  Role: {displayRole}
                </Text>
              )}
            </Stack>
            <Menu.Divider />
            
            {/* Break Timer Section */}
            {isAuthenticated && (
              <>
                <Menu.Label>Break Timer</Menu.Label>
                {isBreakTimerRunning ? (
                  <>
                    <Menu.Item
                      leftSection={<Icon icon="tabler:player-pause" width={16} />}
                      onClick={onPauseBreakTimer}
                    >
                      Pause Timer
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<Icon icon="tabler:player-stop" width={16} />}
                      onClick={onStopBreakTimer}
                      color="red"
                    >
                      Stop Timer
                    </Menu.Item>
                    <Menu.Divider />
                    <Stack gap="xs" px="sm" py="xs">
                      <Text size="xs" c="dimmed">Time Remaining</Text>
                      <Badge size="lg" color="blue" variant="filled">
                        {formatTime(breakTimerTimeRemaining)}
                      </Badge>
                    </Stack>
                  </>
                ) : (
                  <Menu.Item
                    leftSection={<Icon icon="tabler:player-play" width={16} />}
                    onClick={onStartBreakTimer}
                  >
                    Start Break Timer
                  </Menu.Item>
                )}
                <Menu.Divider />
              </>
            )}
            
            {/* Settings Section */}
            {isAuthenticated && (
              <>
                <Menu.Label>Settings</Menu.Label>
                <Menu.Item
                  leftSection={<Icon icon="tabler:settings" width={16} />}
                  onClick={() => navigate('/settings')}
                >
                  Settings
                </Menu.Item>
                <Menu.Item
                  leftSection={<Icon icon={syncEnabled ? 'tabler:cloud-check' : 'tabler:cloud-off'} width={16} />}
                  onClick={toggleSync}
                  color={syncEnabled ? 'green' : undefined}
                >
                  Sync {syncEnabled ? 'Enabled' : 'Disabled'}
                </Menu.Item>
                <Menu.Item
                  leftSection={<Icon icon={colorScheme === 'dark' ? 'tabler:sun' : 'tabler:moon'} width={16} />}
                  onClick={toggleColorScheme}
                >
                  {colorScheme === 'dark' ? 'Light' : 'Dark'} Mode
                </Menu.Item>
                <Menu.Divider />
              </>
            )}

            {isAuthenticated && (
              <>
                <Menu.Label>API</Menu.Label>
                <Menu.Item
                  leftSection={<Icon icon="tabler:shield-check" width={16} />}
                  onClick={handleApiHealthCheck}
                  disabled={isTestingApi || !hasApiAudience}
                >
                  {isTestingApi ? 'Testing API...' : 'Test API Health Check'}
                </Menu.Item>
                <Menu.Divider />
              </>
            )}

            <Menu.Item leftSection={<Icon icon="tabler:key" width={16} />}
              onClick={() => {
                if (storageStatus !== 'remote') { setKeyLoginOpened(true); return }
                void disconnectStorage().then(warning => {
                  if (warning) notifications.show({ color: 'orange', title: 'Key Logout', message: warning })
                }).catch(reason => notifications.show({ color: 'red', title: 'Key Logout', message: reason instanceof Error ? reason.message : 'Logout failed.' }))
              }}>
              {storageStatus === 'remote' ? 'Key Logout' : 'Key Login'}
            </Menu.Item>
            {!isAuthenticated && <Menu.Item leftSection={<Icon icon="tabler:settings" width={16} />}
              onClick={() => navigate('/settings')}>Settings</Menu.Item>}
            {/* About Section */}
            <Menu.Item
              leftSection={<Icon icon="tabler:info-circle" width={16} />}
              onClick={onAboutClick}
            >
              About
            </Menu.Item>

            <Menu.Divider />
            
            {/* Account Section */}
            {isAuthenticated ? (
              <>
                <Menu.Item leftSection={<Icon icon="tabler:user" width={16} />} onClick={() => navigate('/profile')}>
                  Profile
                </Menu.Item>
                <Menu.Item
                  leftSection={<Icon icon="tabler:logout" width={16} />}
                  onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
                >
                  Logout
                </Menu.Item>
              </>
            ) : (
              <Menu.Item
                leftSection={<Icon icon="tabler:login" width={16} />}
                onClick={handleLogin}
              >
                Login
              </Menu.Item>
            )}
          </Menu.Dropdown>
        </Menu>
        <KeyLoginModal opened={keyLoginOpened} onClose={() => setKeyLoginOpened(false)} />
      </Group>
    </Group>
  )
}
