import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActionIcon, Alert, Box, Group, NativeSelect, Popover, Stack, Text, Tooltip } from '@mantine/core'
import { Icon } from '@iconify/react'
import volumeIcon from '@iconify-icons/tabler/volume'
import playIcon from '@iconify-icons/tabler/player-play'
import pauseIcon from '@iconify-icons/tabler/player-pause'
import stopIcon from '@iconify-icons/tabler/player-stop'
import closeIcon from '@iconify-icons/tabler/x'

const highlightName = 'appz-note-speech'
// Speech synthesis is shared by every Notes editor in this document.
let stopActiveReader: (() => void) | undefined

function readingContent(root: HTMLElement) {
  let text = ''
  const segments: { node: globalThis.Text; start: number; end: number }[] = []
  const separate = () => { if (text && !/\s$/.test(text)) text += '\n' }
  const visit = (node: Node) => {
    if (node instanceof window.Text) {
      segments.push({ node, start: text.length, end: text.length + node.length })
      text += node.data
    } else if (node instanceof HTMLElement) {
      if (node.matches('pre, script, style, svg, img, iframe, [contenteditable="false"], [hidden], [aria-hidden="true"]')) return
      const block = node.matches('p, h1, h2, h3, h4, h5, h6, li, tr, td, th, blockquote, br, hr, div')
      if (block) separate()
      node.childNodes.forEach(visit)
      if (block) separate()
    }
  }
  root.childNodes.forEach(visit)
  return { text, segments }
}

function speechChunks(text: string): { text: string; start: number }[] {
  const chunks: { text: string; start: number }[] = []
  for (let offset = 0; offset < text.length;) {
    let end = Math.min(offset + 240, text.length)
    if (end < text.length) {
      const sample = text.slice(offset, end)
      const breaks = [...sample.matchAll(/[.!?](?=\s)|\n/g)]
      const lastBreak = breaks[breaks.length - 1]?.index
      const space = sample.lastIndexOf(' ')
      if (lastBreak !== undefined) end = offset + lastBreak + 1
      else if (space > 0) end = offset + space + 1
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--
    }
    const raw = text.slice(offset, end)
    const value = raw.trim()
    if (value) chunks.push({ text: value, start: offset + raw.indexOf(value) })
    offset = end
  }
  return chunks
}

interface NoteReadAloudProps {
  content: string
  disabled: boolean
  getRoot: () => HTMLElement | null
  children: (reader: { button: ReactNode; popup: ReactNode; opened: boolean }) => ReactNode
}

export function NoteReadAloud({ content, disabled, getRoot, children }: NoteReadAloudProps) {
  const [synthesis] = useState(() => typeof window !== 'undefined' && 'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null)
  const canHighlight = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined'
  const [opened, setOpened] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceUri, setVoiceUri] = useState('')
  const [rate, setRate] = useState('1')
  const [status, setStatus] = useState<'idle' | 'speaking' | 'paused'>('idle')
  const [error, setError] = useState('')
  const active = useRef<SpeechSynthesisUtterance | null>(null)
  const highlight = useRef<Highlight | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)

  const clearHighlight = useCallback(() => {
    if (highlight.current && CSS.highlights.get(highlightName) === highlight.current) CSS.highlights.delete(highlightName)
    highlight.current = null
  }, [])

  const stop = useCallback(() => {
    const owned = active.current
    active.current = null
    if (owned) synthesis?.cancel()
    if (stopActiveReader === stop) stopActiveReader = undefined
    setStatus('idle')
    clearHighlight()
  }, [synthesis, clearHighlight])

  useEffect(() => {
    if (!synthesis) return
    const loadVoices = () => {
      const available = synthesis.getVoices().filter(voice => voice.localService)
      setVoices(available)
      setVoiceUri(current => available.some(voice => voice.voiceURI === current) ? current :
        (available.find(voice => voice.default) ?? available.find(voice => voice.lang === navigator.language) ?? available[0])?.voiceURI ?? '')
    }
    loadVoices()
    synthesis.addEventListener('voiceschanged', loadVoices)
    return () => synthesis.removeEventListener('voiceschanged', loadVoices)
  }, [synthesis])

  useEffect(() => {
    stop()
    setError('')
  }, [content, stop])

  useEffect(() => () => {
    const owned = active.current
    active.current = null
    if (owned) synthesis?.cancel()
    if (stopActiveReader === stop) stopActiveReader = undefined
    clearHighlight()
  }, [synthesis, stop, clearHighlight])

  const fail = (reason: unknown) => {
    stop()
    setError(reason instanceof Error ? reason.message : 'Read aloud failed. Try another on-device voice.')
  }

  const play = () => {
    if (!synthesis || !canHighlight) return
    const root = getRoot()
    if (!root) {
      setError('The note is not ready to read. Reopen read aloud and try again.')
      return
    }
    const { text, segments } = readingContent(root)
    const voice = synthesis.getVoices().find(item => item.voiceURI === voiceUri && item.localService)
    if (!voice) {
      setError('The selected on-device voice is unavailable. Select another voice or install a system voice.')
      return
    }
    const chunks = speechChunks(text)
    if (!chunks.length) {
      setError('There is no readable text. Code blocks and diagrams are skipped.')
      return
    }
    stopActiveReader?.()
    stopActiveReader = stop
    setError('')
    const showHighlight = (start: number, end: number) => {
      const selected = segments.filter(segment => segment.end > start && segment.start < end)
      if (!selected.length || selected.some(segment => !segment.node.isConnected)) { stop(); return false }
      try {
        const ranges = selected.map(segment => {
          const range = document.createRange()
          range.setStart(segment.node, Math.min(segment.node.length, Math.max(0, start - segment.start)))
          range.setEnd(segment.node, Math.min(segment.node.length, end - segment.start))
          return range
        })
        const next = new Highlight(...ranges)
        highlight.current = next
        CSS.highlights.set(highlightName, next)
        selected[0].node.parentElement?.scrollIntoView({ block: 'nearest' })
        return true
      } catch (reason) { fail(reason); return false }
    }
    const speak = (index: number) => {
      const chunk = chunks[index]
      if (!chunk) { stop(); return }
      const utterance = new SpeechSynthesisUtterance(chunk.text)
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = Number(rate)
      active.current = utterance
      if (!showHighlight(chunk.start, chunk.start + chunk.text.length)) return
      utterance.onboundary = event => {
        if (active.current !== utterance || event.name !== 'word' || event.charIndex < 0 || event.charIndex >= chunk.text.length) return
        const start = chunk.start + event.charIndex
        const length = event.charLength > 0 ? event.charLength : chunk.text.slice(event.charIndex).match(/^\S+/u)?.[0].length ?? 1
        showHighlight(start, Math.min(start + length, chunk.start + chunk.text.length))
      }
      utterance.onend = () => { if (active.current === utterance) speak(index + 1) }
      utterance.onerror = event => {
        if (active.current !== utterance) return
        stop()
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          setError(`Read aloud failed (${event.error}). Try another on-device voice.`)
        }
      }
      try { synthesis.speak(utterance) } catch (reason) { fail(reason) }
    }
    try {
      if (synthesis.paused) synthesis.resume()
      setStatus('speaking')
      speak(0)
    } catch (reason) { fail(reason) }
  }

  const togglePause = () => {
    if (!synthesis || !active.current) return
    try {
      if (status === 'paused') {
        synthesis.resume()
        setStatus('speaking')
      } else {
        synthesis.pause()
        setStatus('paused')
      }
    } catch (reason) { fail(reason) }
  }

  const close = () => { setOpened(false); stop(); trigger.current?.focus() }
  const button = <Tooltip label="Read aloud"><Box component="span" display="inline-flex"><Popover.Target>
        <ActionIcon ref={trigger} type="button" aria-label="Read aloud" variant={opened ? 'light' : 'subtle'} disabled={disabled}
          aria-expanded={opened} data-mantine-stop-propagation={opened} onMouseDown={event => event.preventDefault()} onClick={() => {
            if (opened) close()
            else setOpened(true)
          }}>
          <Icon icon={volumeIcon} width={18} />
        </ActionIcon>
      </Popover.Target></Box></Tooltip>

  const popup = <Popover.Dropdown role="dialog" aria-label="Read aloud controls" aria-labelledby="" maw="calc(100vw - 2rem)" data-mantine-stop-propagation
      onKeyDownCapture={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.stopPropagation()
          close()
        }
      }}>
      <Stack gap="sm">
        <Text fw={600}>Read aloud</Text>
        {!synthesis ? <Alert color="yellow">Read aloud is not supported by this browser.</Alert> :
          !canHighlight ? <Alert color="yellow">This browser does not support in-note highlighting. Update your browser to use read aloud.</Alert> : <>
        <Group gap="sm" align="flex-end">
          <NativeSelect label="Voice" value={voiceUri} disabled={!voices.length} flex="1 1 14rem" miw={0} data-mantine-stop-propagation
            data={voices.length ? voices.map(voice => ({ value: voice.voiceURI, label: `${voice.name} (${voice.lang})` })) : [{ value: '', label: 'No on-device voices available' }]}
            onChange={event => { stop(); setVoiceUri(event.currentTarget.value); setError('') }} />
          <NativeSelect label="Reading speed" value={rate} w={110} data-mantine-stop-propagation
            data={['0.5', '0.75', '1', '1.25', '1.5', '2'].map(value => ({ value, label: `${value}x` }))}
            onChange={event => { stop(); setRate(event.currentTarget.value) }} />
          <Group gap="xs" pb={4}>
            <Tooltip label={status === 'idle' ? 'Play' : status === 'paused' ? 'Resume' : 'Pause'}>
              <ActionIcon type="button" aria-label={status === 'idle' ? 'Play read aloud' : status === 'paused' ? 'Resume read aloud' : 'Pause read aloud'} data-mantine-stop-propagation
                disabled={!voices.length || disabled} onMouseDown={event => event.preventDefault()} onClick={status === 'idle' ? play : togglePause}>
                <Icon icon={status === 'speaking' ? pauseIcon : playIcon} width={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Stop">
              <ActionIcon type="button" aria-label="Stop read aloud" variant="light" disabled={status === 'idle'} data-mantine-stop-propagation onMouseDown={event => event.preventDefault()} onClick={stop}>
                <Icon icon={stopIcon} width={18} />
              </ActionIcon>
            </Tooltip>
            <Text size="sm" role="status">{status === 'speaking' ? 'Reading...' : status === 'paused' ? 'Paused' : 'Ready'}</Text>
          </Group>
        </Group>
          {!voices.length && <Alert color="yellow">No on-device voices are available. Install a system speech voice, then reopen this page.</Alert>}
        </>}
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Group justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">On-device voices only. Text is highlighted in the note; word tracking depends on the voice. Code blocks and diagrams are skipped.</Text>
          <Tooltip label="Close read aloud">
            <ActionIcon type="button" aria-label="Close read aloud" variant="subtle" data-mantine-stop-propagation onMouseDown={event => event.preventDefault()} onClick={close}>
              <Icon icon={closeIcon} width={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Stack>
    </Popover.Dropdown>
  // Keep playback controls reachable when highlighting scrolls past their trigger.
  return <Popover opened={opened} onChange={value => { setOpened(value); if (!value) stop() }}
    position="bottom-end" width={360} floatingStrategy="fixed" hideDetached={false}
    middlewares={{ shift: { crossAxis: true, limiter: undefined, padding: 8 } }} trapFocus closeOnEscape={false}>
    {children({ button, popup, opened })}
  </Popover>
}
