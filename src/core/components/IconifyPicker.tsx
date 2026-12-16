import { useEffect, useState } from 'react'
import { ActionIcon, Alert, Box, Button, Group, Loader, Modal, SimpleGrid, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { Icon } from '@iconify/react'
import fileIcon from '@iconify-icons/tabler/file-text'
import { sanitizeIconSvg } from './sanitizeIconSvg'
import { iconifySvgUrl } from './iconifyUrl'
import { StoredIcon, type StoredIconData } from './StoredIcon'

const iconifyApi = 'https://api.iconify.design'

async function loadIcon(name: string, signal: AbortSignal): Promise<StoredIconData> {
  const response = await fetch(iconifySvgUrl(name), { signal })
  if (!response.ok) throw new Error(`Could not load the selected icon (${response.status}).`)
  return { name, svg: sanitizeIconSvg(await response.text()) }
}

export function IconifyPicker({ value, onChange, disabled = false, compact = false }: {
  value?: StoredIconData | null
  onChange: (icon: StoredIconData | null) => void
  disabled?: boolean
  compact?: boolean
}) {
  const [opened, setOpened] = useState(false)
  const [query, setQuery] = useState('')
  const [names, setNames] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!opened || query.trim().length < 2) {
      setNames([])
      setError('')
      setLoading(false)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const url = new URL(`${iconifyApi}/search`)
        url.searchParams.set('query', query.trim().slice(0, 60))
        url.searchParams.set('limit', '24')
        url.searchParams.set('prefixes', 'lucide,material-symbols,tabler,mdi,solar')
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error(`Icon search failed (${response.status}).`)
        const result = await response.json() as { icons?: unknown }
        if (!Array.isArray(result.icons) || !result.icons.every(name => typeof name === 'string' && /^[a-z0-9-]+:[a-z0-9-]+$/i.test(name))) {
          throw new Error('Icon provider returned an invalid search result.')
        }
        setNames(result.icons as string[])
      } catch (reason) {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'Icon search failed.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 350)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [opened, query])

  const pick = async (name: string) => {
    const controller = new AbortController()
    setError('')
    try {
      onChange(await loadIcon(name, controller.signal))
      setOpened(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the selected icon.')
    }
  }

  return (
    <>
      {compact ? <Tooltip label="Choose note icon">
        <ActionIcon type="button" aria-label="Choose note icon" variant="subtle" size="lg" disabled={disabled} onClick={() => setOpened(true)}>
          {value ? <StoredIcon icon={value} size={26} /> : <Icon icon={fileIcon} width={26} />}
        </ActionIcon>
      </Tooltip> : <Group>
        <Button type="button" variant="light" leftSection={value ? <StoredIcon icon={value} size={18} /> : <Icon icon="lucide:icons" />} disabled={disabled} onClick={() => setOpened(true)}>
          {value ? value.name : 'Choose icon'}
        </Button>
        {value && <ActionIcon type="button" aria-label="Remove note icon" variant="subtle" disabled={disabled} onClick={() => onChange(null)}><Icon icon="lucide:x" /></ActionIcon>}
      </Group>}
      <Modal opened={opened} onClose={() => setOpened(false)} title="Search Iconify icons" size="lg">
        <Stack>
          {compact && value && <Button type="button" variant="subtle" onClick={() => { onChange(null); setOpened(false) }}>Remove note icon</Button>}
          <TextInput autoFocus label="Search icon sets" description="Only this search term is sent to Iconify; note content is never sent." placeholder="For example: travel, book, idea" value={query} onChange={event => setQuery(event.currentTarget.value)} />
          {loading && <Loader size="sm" />}
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {!loading && query.trim().length >= 2 && !error && names.length === 0 && <Text c="dimmed">No icons found.</Text>}
          <SimpleGrid cols={{ base: 3, sm: 4, md: 6 }}>
            {names.map(name => (
              <Button key={name} variant="subtle" size="compact-sm" aria-label={`Select ${name}`} title={name} onClick={() => void pick(name)}>
                <Box component="span" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon icon={name} width={20} color="var(--mantine-primary-color-filled)" />
                  <Text size="xs" lineClamp={1}>{name.split(':')[1]}</Text>
                </Box>
              </Button>
            ))}
          </SimpleGrid>
          <Text size="xs" c="dimmed">Icons come from Iconify’s <a href="https://icon-sets.iconify.design/" target="_blank" rel="noreferrer">open-source icon sets</a>, which have individual licenses.</Text>
        </Stack>
      </Modal>
    </>
  )
}
