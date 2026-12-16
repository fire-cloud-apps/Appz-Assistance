import classes from './StoredIcon.module.css'

export interface StoredIconData {
  name: string
  svg: string
}

export function StoredIcon({ icon, size = 20, className }: { icon: StoredIconData; size?: number; className?: string }) {
  const image = `url("data:image/svg+xml,${encodeURIComponent(icon.svg)}")`
  return (
    <span
      aria-hidden="true"
      className={[classes.noteIcon, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size, maskImage: image, WebkitMaskImage: image }}
    />
  )
}
