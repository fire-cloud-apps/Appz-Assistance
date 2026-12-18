import { ActionIcon, Group, Tooltip } from '@mantine/core'
import { Icon } from '@iconify/react'
import editIcon from '@iconify-icons/tabler/edit'
import previewIcon from '@iconify-icons/tabler/eye'
import markdownIcon from '@iconify-icons/tabler/markdown'

export type EditorMode = 'edit' | 'preview'

export function EditorModeButtons({ label, mode, onChange, onMarkdownPreview, markdownPreviewActive = false }: {
  label: string
  mode: EditorMode
  onChange: (mode: EditorMode) => void
  onMarkdownPreview?: () => void
  markdownPreviewActive?: boolean
}) {
  return <Group role="group" aria-label={`${label} mode`} gap="xs">
    {([
      { value: 'edit', label: 'Edit', icon: editIcon },
      { value: 'preview', label: 'Preview', icon: previewIcon },
    ] as const).map(item => <Tooltip key={item.value} label={item.label} events={{ hover: true, focus: true, touch: false }}>
      <ActionIcon type="button" aria-label={item.label} aria-pressed={!markdownPreviewActive && mode === item.value}
        variant={!markdownPreviewActive && mode === item.value ? 'filled' : 'subtle'} onClick={() => onChange(item.value)}>
        <Icon icon={item.icon} width={18} />
      </ActionIcon>
    </Tooltip>)}
    {onMarkdownPreview && <Tooltip label="Markdown preview" events={{ hover: true, focus: true, touch: false }}>
      <ActionIcon type="button" aria-label="Markdown preview" aria-pressed={markdownPreviewActive}
        variant={markdownPreviewActive ? 'filled' : 'subtle'} onMouseDown={event => event.preventDefault()} onClick={onMarkdownPreview}>
        <Icon icon={markdownIcon} width={18} />
      </ActionIcon>
    </Tooltip>}
  </Group>
}
