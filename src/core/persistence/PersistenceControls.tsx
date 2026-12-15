import { useState } from 'react'
import { Alert, Button, Card, Group, Modal, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { connectStorage, disconnectStorage, saveConnection, useStorageState } from './runtime'
import { copyGuestData, guestDataSummary } from './migration'

export function KeyLoginModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const connection = useStorageState(state => state.connection)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reducedMotion = useReducedMotion()
  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await connectStorage(connection, apiKey)
      setApiKey('')
      onClose()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Key Login failed.') }
    finally { setBusy(false) }
  }
  return <Modal opened={opened} onClose={() => { if (!busy) { setApiKey(''); setError(null); onClose() } }}
    title="Key Login" centered transitionProps={{ transition: 'pop', duration: reducedMotion ? 0 : 180 }}
    closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <Stack>
        <Text size="sm">Connect to {connection.database} at {connection.endpoint}. Configure a different endpoint in Settings.</Text>
        <PasswordInput label="API Key" value={apiKey} onChange={event => setApiKey(event.currentTarget.value)}
          autoComplete="off" disabled={busy} required data-autofocus />
        <Text size="xs" c="dimmed">The scoped key is saved in this browser&apos;s IndexedDB. Use a trusted device; browser scripts can access stored credentials.</Text>
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={busy}>Key Login</Button>
      </Stack>
    </form>
  </Modal>
}

export function PersistenceSettings() {
  const state = useStorageState()
  const [connection, setConnection] = useState(state.connection)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setMessage(null)
    try { await operation() }
    catch (reason) { notifications.show({ color: 'red', title: 'Persistence', message: reason instanceof Error ? reason.message : 'Operation failed.' }) }
    finally { setBusy(false) }
  }
  return <Card withBorder p="lg">
    <Stack>
      <Title order={4}>Persistence storage</Title>
      <Text size="sm">Storage: {state.status === 'remote' ? `QuillDB / ${state.connection.database}` : state.status === 'guest' ? 'Guest / IndexedDB' : state.status}</Text>
      <Text size="sm" c="dimmed">An administrator must provision a private appz-&lt;workspace&gt; database and a writable key scoped only to that database. QuillDB requires lowercase names with hyphens; AppZ_ names are normalized when saved. Different keys for the same database share its data.</Text>
      <TextInput label="API endpoint" value={connection.endpoint} disabled={state.status === 'remote' || busy}
        onChange={event => setConnection({ ...connection, endpoint: event.currentTarget.value })} />
      <TextInput label="Workspace database" value={connection.database} disabled={state.status === 'remote' || busy}
        onChange={event => setConnection({ ...connection, database: event.currentTarget.value })} />
      <TextInput label="REST path" value={connection.restPath} disabled={state.status === 'remote' || busy}
        onChange={event => setConnection({ ...connection, restPath: event.currentTarget.value })} />
      <Group>
        <Button disabled={state.status === 'remote'} loading={busy} onClick={() => void run(async () => {
          await saveConnection(connection); setMessage('Connection saved. Open Key Login in the profile menu.')
        })}>Save connection</Button>
        {state.status === 'remote' && <>
          <Button variant="light" loading={busy} onClick={() => void run(async () => {
            const warning = await disconnectStorage()
            if (warning) notifications.show({ color: 'orange', title: 'Key Logout', message: warning })
          })}>Key Logout</Button>
          <Button variant="outline" loading={busy} onClick={() => void run(async () => {
            const summary = await guestDataSummary()
            if (window.confirm(`${summary}\nCopy these records and guest preferences to ${state.connection.database}? Existing remote IDs will be skipped. Guest data will not be deleted. Only copy data intended for this private workspace.`)) {
              setMessage(await copyGuestData())
            }
          })}>Copy guest data</Button>
        </>}
      </Group>
      {message && <Alert color="blue">{message}</Alert>}
      {state.error && <Alert color="red">{state.error}</Alert>}
    </Stack>
  </Card>
}
