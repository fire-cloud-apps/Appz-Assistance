import { UnstyledButton, Paper, Group, Stack, Text, Badge, ActionIcon, Menu } from '@mantine/core'
import { Icon } from '@iconify/react'
import { Note } from '../../data/models/Note'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { MarkdownText } from '../../../../core/components/MarkdownPreview'
import { StoredIcon } from '../../../../core/components/StoredIcon'

dayjs.extend(relativeTime)

interface NoteListItemProps {
  note: Note
  onClick?: () => void
  onEdit?: () => void
  onDelete?: () => void
}

function stripHtml(html: string): string {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return tmp.textContent || tmp.innerText || ''
}

export function NoteListItem({ note, onClick, onEdit, onDelete }: NoteListItemProps) {
  const previewContent = note.contentHtml ? stripHtml(note.content || '') : note.content || ''

  return (
      <Paper 
        p="md" 
        radius="md"
        withBorder
        style={{ 
          borderColor: note.color ? `var(--mantine-color-${note.color}-4)` : undefined,
          transition: 'all 0.2s ease'
        }}
      >
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <UnstyledButton aria-label={`Open ${note.title}`} onClick={onClick} style={{ flex: 1, minWidth: 0 }}>
          <Stack gap={4} style={{ overflow: 'hidden' }}>
            <Group gap="xs" wrap="nowrap">
              {note.icon && <StoredIcon icon={note.icon} size={18} />}
              {note.isPinned && <Icon icon="tabler:pin" width={14} style={{ color: 'var(--mantine-color-orange-6)' }} />}
              {note.isFavorite && <Icon icon="tabler:star" width={14} style={{ color: 'var(--mantine-color-yellow-6)', fill: 'var(--mantine-color-yellow-6)' }} />}
              <Text fw={500} lineClamp={1}>{note.title}</Text>
            </Group>
            {previewContent && (
              <Text size="xs" c="dimmed" lineClamp={2}>
                {note.contentHtml ? previewContent : <MarkdownText value={previewContent} />}
              </Text>
            )}
            <Group gap="xs">
              {note.tags?.slice(0, 3).map((tag, index) => (
                <Badge key={index} size="xs" variant="light">{tag}</Badge>
              ))}
              {note.tags && note.tags.length > 3 && (
                <Text size="xs" c="dimmed">+{note.tags.length - 3}</Text>
              )}
            </Group>
          </Stack>
          </UnstyledButton>
          <Stack gap="xs" align="flex-end">
            <Text size="xs" c="dimmed" visibleFrom="sm">
              {dayjs(note.updatedAt).fromNow()}
            </Text>
            <Menu shadow="md" width={160} position="bottom-end">
              <Menu.Target>
                <ActionIcon
                  aria-label={`Actions for ${note.title}`}
                  title={`Actions for ${note.title}`}
                  variant="subtle"
                  size={44}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon icon="tabler:dots-vertical" width={16} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<Icon icon="tabler:edit" width={14} />}
                  onClick={(e) => {
                    e.stopPropagation()
                    onEdit?.()
                  }}
                >
                  Edit
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  color="red"
                  leftSection={<Icon icon="tabler:trash" width={14} />}
                  onClick={(e) => {
                    e.stopPropagation()
                    onDelete?.()
                  }}
                >
                  Delete
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Stack>
        </Group>
      </Paper>
  )
}
