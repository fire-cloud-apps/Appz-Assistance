import { ActionIcon, Group, Tooltip } from '@mantine/core'
import { Icon } from '@iconify/react'
import editIcon from '@iconify-icons/tabler/edit'
import previewIcon from '@iconify-icons/tabler/eye'

export type EditorMode = 'edit' | 'preview'

export function EditorModeButtons({ label, mode, onChange }: {
  label: string
  mode: EditorMode
  onChange: (mode: EditorMode) => void
}) {
  return <Group role="group" aria-label={`${label} mode`} gap="xs">
    {([
      { value: 'edit', label: 'Edit', icon: editIcon },
      { value: 'preview', label: 'Preview', icon: previewIcon },
    ] as const).map(item => <Tooltip key={item.value} label={item.label} events={{ hover: true, focus: true, touch: false }}>
      <ActionIcon type="button" aria-label={item.label} aria-pressed={mode === item.value}
        variant={mode === item.value ? 'filled' : 'subtle'} onClick={() => onChange(item.value)}>
        <Icon icon={item.icon} width={18} />
      </ActionIcon>
    </Tooltip>)}
  </Group>
}
