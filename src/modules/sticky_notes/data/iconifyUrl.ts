export function iconifySvgUrl(name: string): string {
  if (!/^[a-z0-9-]+:[a-z0-9-]+$/i.test(name)) throw new Error('Invalid icon name.')
  const [prefix, icon] = name.split(':')
  return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(icon)}.svg`
}
