import { useState } from 'react'
import { Alert, Button, Group, Modal, NativeSelect, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { getFolderPath, getFolderSubtree } from '../../domain/folderHierarchy'
import { useAllFolders, useMoveFolder } from '../hooks/useNoteQueries'

export function MoveFolderModal({ folderId, onClose }: { folderId: string; onClose: () => void }) {
  const { data: folders, isLoading, isError, refetch } = useAllFolders()
  const moveFolder = useMoveFolder()
  const [destination, setDestination] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const folder = folders?.find(item => item.id === folderId)
  let hierarchyError: string | null = null
  let destinations = [{ value: '', label: 'Notes (top level)' }]
  if (folders) {
    try {
      getFolderPath(folders, folderId)
      const excluded = new Set(getFolderSubtree(folders, folderId).map(item => item.id))
      destinations = destinations.concat(folders.filter(item => !excluded.has(item.id)).map(item => ({
        value: item.id,
        label: getFolderPath(folders, item.id).map(parent => parent.name).join(' / '),
      })).sort((a, b) => a.label.localeCompare(b.label)))
    } catch (reason) {
      hierarchyError = reason instanceof Error ? reason.message : 'Could not load the folder hierarchy.'
    }
  }
  const close = () => { if (!moveFolder.isPending) onClose() }
  const submit = async () => {
    setSaveError(null)
    try {
      await moveFolder.mutateAsync({ folderId, parentId: destination || null })
      notifications.show({ color: 'green', message: 'Folder moved.' })
      onClose()
    } catch (reason) {
      console.error('Failed to move folder:', reason)
      setSaveError(reason instanceof Error ? reason.message : 'Could not move folder. Please try again.')
    }
  }
  return <Modal opened onClose={close} title="Move Folder" centered
    closeOnClickOutside={!moveFolder.isPending} closeOnEscape={!moveFolder.isPending} withCloseButton={!moveFolder.isPending}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <Stack gap="md">
        <Text>Move {folder?.name ?? 'folder'} with all its subfolders and notes. Contents will not be changed.</Text>
        {isLoading && <Text size="sm">Loading folders...</Text>}
        {isError && <Alert color="red" role="alert">Could not load destinations.
          <Button size="compact-xs" variant="subtle" onClick={() => void refetch()}>Retry</Button>
        </Alert>}
        {hierarchyError && <Alert color="red" role="alert">{hierarchyError}</Alert>}
        <NativeSelect label="Destination" data={destinations} value={destination}
          disabled={isLoading || isError || !!hierarchyError || moveFolder.isPending}
          onChange={event => { setDestination(event.currentTarget.value); setSaveError(null) }} />
        {saveError && <Alert color="red" role="alert">{saveError}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" disabled={moveFolder.isPending} onClick={close}>Cancel</Button>
          <Button type="submit" loading={moveFolder.isPending}
            disabled={!folder || isLoading || isError || !!hierarchyError || folder.parentId === (destination || null)}>
            Move
          </Button>
        </Group>
      </Stack>
    </form>
  </Modal>
}
