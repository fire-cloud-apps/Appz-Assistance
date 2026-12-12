import type { StickyIcon } from '../domain/stickyNote'
import classes from './StickyNotesScreen.module.css'

export function StickyNoteIcon({ icon, size = 20, className }: { icon: StickyIcon; size?: number; className?: string }) {
  const image = `url("data:image/svg+xml,${encodeURIComponent(icon.svg)}")`
  return (
    <span
      aria-hidden="true"
      className={[classes.noteIcon, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size, maskImage: image, WebkitMaskImage: image }}
    />
  )
}
