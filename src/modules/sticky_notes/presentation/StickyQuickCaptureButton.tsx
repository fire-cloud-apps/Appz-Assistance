import { Button } from '@mantine/core'
import { Icon } from '@iconify/react'
import { notifications } from '@mantine/notifications'
import { useNavigate } from 'react-router-dom'
import { createSticky } from '../data/stickyRepository'
import { newStickyNote } from '../domain/stickyNote'

export function StickyQuickCaptureButton() {
  const navigate = useNavigate()
  const capture = async () => {
    try {
      const note = newStickyNote()
      await createSticky(note)
      navigate(`/sticky-notes/note/${note.id}`)
    } catch (reason) {
      notifications.show({ color: 'red', title: 'Quick capture failed', message: reason instanceof Error ? reason.message : 'Could not create a sticky note.' })
    }
  }
  return <Button size="compact-sm" variant="light" leftSection={<Icon icon="lucide:sticky-note" />} onClick={() => { void capture() }}>Capture</Button>
}
