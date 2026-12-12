import { useEffect } from 'react'
import { notifications } from '@mantine/notifications'
import { claimDueReminders, cleanupStickyTrash } from '../data/stickyRepository'
import { showNotification } from '../../../core/services/notificationService'

export function useStickyMaintenance() {
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const due = await claimDueReminders()
        for (const note of due) {
          const title = note.title || 'Untitled note'
          notifications.show({ title: 'Sticky note reminder', message: title, autoClose: false })
          if ('Notification' in window && Notification.permission === 'granted') {
            showNotification('Sticky note reminder', { body: title, tag: `sticky-${note.id}`, targetUrl: `/sticky-notes/note/${note.id}` })
          }
        }
      } catch (reason) {
        console.error('Sticky note reminders failed:', reason)
        if (active) notifications.show({ color: 'red', title: 'Sticky Notes', message: 'Could not check reminders. Please reload the app.' })
      }
    }
    void cleanupStickyTrash().catch(reason => {
      console.error('Sticky note cleanup failed:', reason)
      if (active) notifications.show({ color: 'red', title: 'Sticky Notes', message: 'Could not clean up expired notes.' })
    })
    void check()
    const timer = window.setInterval(() => { void check() }, 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])
}
