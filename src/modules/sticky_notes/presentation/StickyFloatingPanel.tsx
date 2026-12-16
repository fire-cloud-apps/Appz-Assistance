import { useEffect, useState } from 'react'
import { ActionIcon, Box, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useStorageLiveQuery as useLiveQuery } from '../../../core/persistence/useStorageLiveQuery'
import { Icon } from '@iconify/react'
import { useNavigate } from 'react-router-dom'
import { stickyDb } from '../data/stickyDatabase'
import { StoredIcon } from '../../../core/components/StoredIcon'
import { MarkdownText } from '../../../core/components/MarkdownPreview'
import classes from './StickyNotesScreen.module.css'
import { scopedDeviceKey } from '../../../core/persistence/runtime'

export function StickyFloatingPanel() {
  const STORAGE_KEY = scopedDeviceKey('sticky-floating-note')
  const [noteId, setNoteId] = useState(() => localStorage.getItem(STORAGE_KEY))
  const note = useLiveQuery(() => noteId ? stickyDb.notes.get(noteId) : undefined, [noteId])
  const navigate = useNavigate()
  useEffect(() => {
    const sync = () => setNoteId(localStorage.getItem(STORAGE_KEY))
    window.addEventListener('sticky-floating-change', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('sticky-floating-change', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  if (!noteId || !note || note.deletedAt || note.sealed) return null

  const close = () => {
    localStorage.removeItem(STORAGE_KEY)
    setNoteId(null)
    window.dispatchEvent(new Event('sticky-floating-change'))
  }

  return (
    <Paper className="sticky-floating-panel" withBorder shadow="lg" p="sm" style={{
      position: 'fixed', right: 20, bottom: 20, width: 'min(320px, calc(100vw - 40px))',
      zIndex: 300, backgroundColor: 'var(--mantine-color-body)',
    }}>
      {note.icon && <StoredIcon icon={note.icon} size={44} className={`${classes.backgroundIcon} ${classes.floatingIcon}`} />}
      <Stack gap="xs" className={classes.cardContent}>
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600} lineClamp={1}>{note.title || 'Untitled note'}</Text>
          <ActionIcon aria-label="Close floating note" variant="subtle" onClick={close}><Icon icon="lucide:x" /></ActionIcon>
        </Group>
        <Text size="sm" lineClamp={5} style={{ whiteSpace: 'pre-wrap' }}>
          {note.items ? note.items.map(item => `${item.checked ? '☑' : '☐'} ${item.text}`).join('\n') : <MarkdownText value={note.text || 'Empty note'} />}
        </Text>
        <Box><Button size="xs" variant="light" onClick={() => navigate(`/sticky-notes/note/${note.id}`)}>Open to edit</Button></Box>
      </Stack>
    </Paper>
  )
}
