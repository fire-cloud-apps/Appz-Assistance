import { Component, useEffect, useState, type ReactNode } from 'react'
import { Alert, Button, Center, Loader, Stack, Text } from '@mantine/core'
import { changed, disconnectStorage, initializeStorage, useStorageState } from './runtime'
import { KeyLoginModal, PersistenceSettings } from './PersistenceControls'
import { notifications } from '@mantine/notifications'

class StorageErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error: error.message } }
  render() {
    if (this.state.error) return <Stack p="xl">
      <Alert color="red" title="Storage operation failed">{this.state.error}</Alert>
      <Text>No local fallback was used. Reconnect in Settings or explicitly return to guest mode.</Text>
      <Button onClick={() => this.setState({ error: null })}>Retry</Button>
      <PersistenceSettings />
    </Stack>
    return this.props.children
  }
}

export function PersistenceGate({ children }: { children: ReactNode }) {
  const { status, identity, error } = useStorageState()
  const [loginOpened, setLoginOpened] = useState(false)
  useEffect(() => { void initializeStorage() }, [])
  useEffect(() => {
    const report = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        notifications.show({ id: 'persistence-error', color: 'red', title: 'QuillDB operation failed', message: event.detail, autoClose: false })
      }
    }
    window.addEventListener('appz-storage-error', report)
    return () => window.removeEventListener('appz-storage-error', report)
  }, [])
  useEffect(() => {
    if (status !== 'remote') return
    const timer = window.setInterval(changed, 30_000)
    return () => window.clearInterval(timer)
  }, [status])
  if (status === 'initializing' || status === 'connecting') return <Center mih="100dvh"><Loader aria-label="Connecting storage" /></Center>
  if (status === 'error') return <Stack p="xl" maw={800} mx="auto">
    <Alert color="red" title="QuillDB is disconnected">{error}</Alert>
    <PersistenceSettings />
    <Button onClick={() => setLoginOpened(true)}>Key Login / Reconnect</Button>
    <Button variant="light" onClick={() => {
      void disconnectStorage().catch(reason => window.alert(reason instanceof Error ? reason.message : 'Could not return to guest mode.'))
    }}>Forget Key and return to guest</Button>
    <KeyLoginModal opened={loginOpened} onClose={() => setLoginOpened(false)} />
  </Stack>
  return <StorageErrorBoundary key={identity}>{children}</StorageErrorBoundary>
}
