import { Card, Group, Text, Stack, ActionIcon, Menu } from '@mantine/core'
import { Icon } from '@iconify/react'
import folderIcon from '@iconify-icons/tabler/folder'
import moveIcon from '@iconify-icons/tabler/folder-symlink'
import { Folder } from '../../data/models/Folder'
import { useNoteCountByFolder } from '../hooks/useNoteQueries'
import { MarkdownText } from '../../../../core/components/MarkdownPreview'

interface FolderCardProps {
  folder: Folder
  onSelect?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onAddNote?: () => void
  onAddSubfolder?: () => void
  onMove?: () => void
}

export function FolderCard({ 
  folder, 
  onSelect, 
  onEdit, 
  onDelete, 
  onAddNote,
  onAddSubfolder,
  onMove
}: FolderCardProps) {
  const { data: noteCount = 0 } = useNoteCountByFolder(folder.id)

  return (
    <Card 
      shadow="sm" 
      p="lg" 
      withBorder
      onClick={onSelect}
      style={{ cursor: 'pointer' }}
    >
      <Group justify="space-between">
        <Group>
          <ActionIcon variant="light" size="lg" color={folder.color || 'blue'} aria-label={`Open ${folder.name}`} title={`Open ${folder.name}`}>
            <Icon icon={folderIcon} width={20} />
          </ActionIcon>
          <Stack gap={0}>
            <Text fw={600}>{folder.name}</Text>
            <Text size="xs" c="dimmed">{noteCount} notes</Text>
          </Stack>
        </Group>
        <Menu shadow="md" width={200} position="bottom-end">
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              aria-label={`Actions for ${folder.name}`}
              title={`Actions for ${folder.name}`}
              onClick={(e) => e.stopPropagation()}
            >
              <Icon icon="tabler:dots-vertical" width={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<Icon icon="tabler:plus" width={16} />}
              onClick={(e) => {
                e.stopPropagation()
                onAddNote?.()
              }}
            >
              New Note
            </Menu.Item>
            {onAddSubfolder && (
              <Menu.Item
                leftSection={<Icon icon="tabler:folder" width={16} />}
                onClick={(e) => {
                  e.stopPropagation()
                  onAddSubfolder?.()
                }}
              >
                New Subfolder
              </Menu.Item>
            )}
            <Menu.Divider />
            <Menu.Item
              leftSection={<Icon icon="tabler:edit" width={16} />}
              onClick={(e) => {
                e.stopPropagation()
                onEdit?.()
              }}
            >
              Edit
            </Menu.Item>
            {onMove && <Menu.Item leftSection={<Icon icon={moveIcon} width={16} />}
              onClick={event => { event.stopPropagation(); onMove() }}>
              Move
            </Menu.Item>}
            <Menu.Item
              color="red"
              leftSection={<Icon icon="tabler:trash" width={16} />}
              onClick={(e) => {
                e.stopPropagation()
                onDelete?.()
              }}
            >
              Delete
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      {folder.description && (
        <Text size="sm" c="dimmed" mt="sm" lineClamp={2}>
          <MarkdownText value={folder.description} />
        </Text>
      )}
    </Card>
  )
}
