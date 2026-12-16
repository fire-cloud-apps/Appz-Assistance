import { useState } from 'react'
import { ActionIcon, Box, Button, Group, NavLink, Text } from '@mantine/core'
import { Icon } from '@iconify/react'
import { StoredIcon } from '../../../../core/components/StoredIcon'
import type { Folder } from '../../data/models/Folder'
import { useAllFolders, useNotesByFolder } from '../hooks/useNoteQueries'

interface NotesFolderNavigationProps {
  activePath: string
  onSelect: (path: string) => void
}

interface FolderBranchProps extends NotesFolderNavigationProps {
  folder: Folder
  foldersByParent: Map<string | null, Folder[]>
}

function FolderContents({ folder, foldersByParent, activePath, onSelect }: FolderBranchProps) {
  const { data: notes, isLoading, isError, refetch } = useNotesByFolder(folder.id)
  const subfolders = foldersByParent.get(folder.id) ?? []

  return (
    <Box pl="md">
      {subfolders.map(subfolder => (
        <FolderBranch
          key={subfolder.id}
          folder={subfolder}
          foldersByParent={foldersByParent}
          activePath={activePath}
          onSelect={onSelect}
        />
      ))}
      {isLoading && <Text size="xs" c="dimmed" pl="sm">Loading notes...</Text>}
      {isError && (
        <Box pl="sm">
          <Text size="xs" c="red" role="alert">Could not load notes.</Text>
          <Button size="compact-xs" variant="subtle" onClick={() => void refetch()}>Retry</Button>
        </Box>
      )}
      {notes?.map(note => {
        const path = `/notes/editor/${note.id}`
        const active = activePath === path
        return (
          <NavLink
            key={note.id}
            component="button"
            type="button"
            label={note.title}
            leftSection={note.icon ? <StoredIcon icon={note.icon} size={18} /> : <Icon icon="lucide:file-text" width={18} />}
            active={active}
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelect(path)}
          />
        )
      })}
      {!isLoading && !isError && notes?.length === 0 && subfolders.length === 0 && (
        <Text size="xs" c="dimmed" pl="sm">No notes or subfolders</Text>
      )}
    </Box>
  )
}

function FolderBranch(props: FolderBranchProps) {
  const { folder, activePath, onSelect } = props
  const [expanded, setExpanded] = useState(false)
  const path = `/notes/folder/${folder.id}`
  const active = activePath === path

  return (
    <Box>
      <Group gap={0} wrap="nowrap">
        <NavLink
          component="button"
          type="button"
          label={folder.name}
          leftSection={<Icon icon="lucide:folder" width={14} />}
          active={active}
          aria-current={active ? 'page' : undefined}
          onClick={() => onSelect(path)}
          style={{ flex: 1, minWidth: 0 }}
        />
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${folder.name}`}
          title={`${expanded ? 'Collapse' : 'Expand'} ${folder.name}`}
          aria-expanded={expanded}
          onClick={() => setExpanded(current => !current)}
        >
          <Icon icon={expanded ? 'lucide:chevron-down' : 'lucide:chevron-right'} width={16} />
        </ActionIcon>
      </Group>
      {expanded && <FolderContents {...props} />}
    </Box>
  )
}

export function NotesFolderNavigation({ activePath, onSelect }: NotesFolderNavigationProps) {
  const { data: folders, isLoading, isError, refetch } = useAllFolders()

  if (isLoading) {
    return <Text size="xs" c="dimmed" pl="sm">Loading folders...</Text>
  }

  if (isError) {
    return (
      <Box pl="sm">
        <Text size="xs" c="red" role="alert">Could not load folders.</Text>
        <Button size="compact-xs" variant="subtle" onClick={() => void refetch()}>Retry</Button>
      </Box>
    )
  }

  const foldersByParent = new Map<string | null, Folder[]>()
  for (const folder of folders ?? []) {
    const siblings = foldersByParent.get(folder.parentId) ?? []
    siblings.push(folder)
    foldersByParent.set(folder.parentId, siblings)
  }

  return (
    <Box role="group" aria-label="Note folders">
      {foldersByParent.get(null)?.map(folder => (
        <FolderBranch
          key={folder.id}
          folder={folder}
          foldersByParent={foldersByParent}
          activePath={activePath}
          onSelect={onSelect}
        />
      ))}
    </Box>
  )
}
