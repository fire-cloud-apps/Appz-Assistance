import { useCallback, useEffect, useRef, useState } from 'react'
import { useStorageLiveQuery as useLiveQuery } from '../../../core/persistence/useStorageLiveQuery'
import { useNavigate } from 'react-router-dom'
import { ActionIcon, Alert, Button, Checkbox, Group, Modal, Select, Stack, TagsInput, Text, TextInput } from '@mantine/core'
import { MarkdownEditor } from '../../../core/components/MarkdownEditor'
import { Icon } from '@iconify/react'
import { notifications } from '@mantine/notifications'
import { stickyDb } from '../data/stickyDatabase'
import { saveProtectedSticky, saveSticky, stickyNoteSchema } from '../data/stickyRepository'
import type { StickyAttachment, StickyColor, StickyNote, StickyRepeat, StickyVersion } from '../domain/stickyNote'
import { IconifyPicker } from '../../../core/components/IconifyPicker'
import { StickyMediaPanel } from './StickyMediaPanel'
import { scopedDeviceKey, useStorageState } from '../../../core/persistence/runtime'

const colors = ['default', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'pink']

function localDateTime(value: string): string {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

interface ProtectedContext {
  password: string
  attachments: StickyAttachment[]
  versions: StickyVersion[]
}

export function StickyEditor({ initial, onClose, protectedContext }: { initial: StickyNote; onClose: () => void; protectedContext?: ProtectedContext }) {
  const remoteStorage = useStorageState(state => state.status === 'remote')
  const navigate = useNavigate()
  const [draft, setDraft] = useState(initial)
  const [storedDraft] = useState((): { note: StickyNote | null; error: string } => {
    try {
      const backup = sessionStorage.getItem(scopedDeviceKey(`sticky-draft:${initial.id}`))
      if (protectedContext) return { note: null, error: 'Protected note drafts stay encrypted at rest; unsaved recovery is disabled while unlocked.' }
      return { note: backup ? stickyNoteSchema.parse(JSON.parse(backup)) : null, error: '' }
    } catch (reason) {
      console.error('Could not read the sticky note draft:', reason)
      return { note: null, error: 'Could not read the saved draft in this browser session.' }
    }
  })
  const [backupWarning, setBackupWarning] = useState(storedDraft.error)
  const [recovered, setRecovered] = useState(storedDraft.note)
  const [protectedAttachments, setProtectedAttachments] = useState(protectedContext?.attachments ?? [])
  const [protectedVersions, setProtectedVersions] = useState(protectedContext?.versions ?? [])
  const [status, setStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [error, setError] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const draftRef = useRef(initial)
  const dirtyRef = useRef(false)
  const lastSavedNote = useRef(initial)
  const protectedVersionsRef = useRef(protectedContext?.versions ?? [])
  const inFlight = useRef<Promise<void> | null>(null)
  const mounted = useRef(true)
  const versions = useLiveQuery(() => stickyDb.versions.where('noteId').equals(initial.id).reverse().sortBy('savedAt'), [initial.id])
  const allNotes = useLiveQuery(() => stickyDb.notes.toArray(), [])
  const backlinks = allNotes?.filter(note =>
    !note.deletedAt && !note.sealed && note.links?.some(link => link.kind === 'sticky' && link.id === initial.id))

  const backup = useCallback((note: StickyNote | null) => {
    try {
      if (protectedContext) {
        sessionStorage.removeItem(scopedDeviceKey(`sticky-draft:${initial.id}`))
        if (mounted.current) setBackupWarning('Protected note drafts stay encrypted at rest; unsaved recovery is disabled while unlocked.')
        return
      }
      if (note) sessionStorage.setItem(scopedDeviceKey(`sticky-draft:${initial.id}`), JSON.stringify(note))
      else sessionStorage.removeItem(scopedDeviceKey(`sticky-draft:${initial.id}`))
      if (mounted.current) setBackupWarning('')
    } catch (reason) {
      console.error('Could not store the sticky note draft:', reason)
      if (mounted.current) setBackupWarning('Draft recovery is unavailable in this browser session. Keep this editor open until saved.')
    }
  }, [initial.id, protectedContext])

  const edit = (change: (note: StickyNote) => StickyNote) => {
    const next = change(draftRef.current)
    draftRef.current = next
    dirtyRef.current = true
    backup(next)
    setDraft(next)
    setStatus('dirty')
    setError('')
  }

  const flush = useCallback(async () => {
    if (inFlight.current) {
      await inFlight.current
      if (dirtyRef.current) await flush()
      return
    }
    if (!dirtyRef.current) return
    const snapshot = draftRef.current
    dirtyRef.current = false
    if (mounted.current) setStatus('saving')
    const saving = (async () => {
      try {
        const versionsForSave = protectedContext ? [...protectedVersionsRef.current] : []
        if (protectedContext && (snapshot.title !== lastSavedNote.current.title ||
          snapshot.text !== lastSavedNote.current.text || JSON.stringify(snapshot.items) !== JSON.stringify(lastSavedNote.current.items))) {
          versionsForSave.push({
            id: crypto.randomUUID(), noteId: snapshot.id, savedAt: new Date().toISOString(),
            title: lastSavedNote.current.title, text: lastSavedNote.current.text, items: lastSavedNote.current.items,
          })
        }
        const saved = protectedContext
          ? await saveProtectedSticky(snapshot, protectedContext.password, protectedAttachments, versionsForSave)
          : await saveSticky(snapshot)
        if (protectedContext) {
          protectedVersionsRef.current = versionsForSave
          setProtectedVersions(versionsForSave)
          lastSavedNote.current = snapshot
        }
        const latest = draftRef.current
        draftRef.current = { ...latest, revision: saved.revision, updatedAt: saved.updatedAt }
        backup(dirtyRef.current ? draftRef.current : null)
        if (mounted.current) {
          setDraft(draftRef.current)
          setStatus(dirtyRef.current ? 'dirty' : 'saved')
        }
      } catch (reason) {
        dirtyRef.current = true
        const message = reason instanceof Error ? reason.message : 'Could not save this note.'
        if (mounted.current) {
          setError(message)
          setStatus('error')
        } else {
          notifications.show({ color: 'red', title: 'Sticky note not saved', message })
        }
        throw reason
      }
    })()
    inFlight.current = saving
    try {
      await saving
    } finally {
      inFlight.current = null
    }
    if (dirtyRef.current) await flush()
  }, [backup, protectedAttachments, protectedContext])

  useEffect(() => {
    if (status !== 'dirty') return
    const timer = window.setTimeout(() => { void flush().catch(() => undefined) }, 800)
    return () => window.clearTimeout(timer)
  }, [draft, flush, status])

  useEffect(() => {
    mounted.current = true
    const warn = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || inFlight.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      mounted.current = false
      window.removeEventListener('beforeunload', warn)
      void flush().catch(() => undefined)
    }
  }, [flush])

  const close = async () => {
    try {
      await flush()
      onClose()
    } catch {
      // The error is shown in the editor; keep the draft open.
    }
  }

  const updateItem = (id: string, patch: { text?: string; checked?: boolean }) =>
    edit(note => ({ ...note, items: note.items?.map(item => item.id === id ? { ...item, ...patch } : item) ?? null }))

  const updateProtectedAttachments = (attachments: StickyAttachment[]) => {
    setProtectedAttachments(attachments)
    dirtyRef.current = true
    setStatus('dirty')
    setError('')
  }

  return (
    <>
      <Modal.Root opened onClose={() => { void close() }} size={expanded ? 'max(70vw, var(--modal-size-lg))' : 'lg'} closeOnClickOutside={false}>
        <Modal.Overlay />
        <Modal.Content>
          <Modal.Header>
            <Modal.Title>Edit sticky note</Modal.Title>
            <Group gap={4} ml="auto" wrap="nowrap">
              <ActionIcon
                variant="subtle"
                aria-label={expanded ? 'Restore editor size' : 'Expand editor'}
                title={expanded ? 'Restore editor size' : 'Expand editor'}
                aria-pressed={expanded}
                onClick={() => setExpanded(current => !current)}
              >
                <Icon icon={expanded ? 'lucide:minimize-2' : 'lucide:maximize-2'} width={18} />
              </ActionIcon>
              <Modal.CloseButton aria-label="Close sticky note" />
            </Group>
          </Modal.Header>
          <Modal.Body>
        <Stack>
          {error && <Alert color="red" title="Save failed" role="alert">{error} Your edits are still in this editor. Copy them before leaving.</Alert>}
          {backupWarning && <Alert color="orange" role="alert">{backupWarning}</Alert>}
          {recovered && <Alert color="orange" title="Unsaved draft found">
            A draft from this browser tab was not saved. Restoring it replaces this note's current editable fields.
            <Group mt="xs">
              <Button size="xs" onClick={() => {
                edit(note => ({ ...note, title: recovered.title, text: recovered.text, items: recovered.items, labels: recovered.labels, color: recovered.color, reminder: recovered.reminder }))
                setRecovered(null)
              }}>Restore draft</Button>
              <Button size="xs" variant="subtle" onClick={() => { backup(null); setRecovered(null) }}>Discard draft</Button>
            </Group>
          </Alert>}
          <TextInput label="Title" disabled={!!recovered} value={draft.title} onChange={event => edit(note => ({ ...note, title: event.currentTarget.value }))} />
          {draft.items === null ? (
            <MarkdownEditor label="Note" defaultMode="preview" disabled={!!recovered} autosize minRows={5} value={draft.text} onChange={text => edit(note => ({ ...note, text }))} />
          ) : (
            <Stack gap="xs">
              <Text size="sm" fw={500}>Checklist</Text>
              {draft.items.map((item, index) => (
                <Group key={item.id} wrap="nowrap" gap="xs">
                  <Checkbox aria-label={`Mark item ${index + 1} complete`} disabled={!!recovered} checked={item.checked} onChange={event => updateItem(item.id, { checked: event.currentTarget.checked })} />
                  <TextInput aria-label={`Checklist item ${index + 1}`} disabled={!!recovered} style={{ flex: 1 }} value={item.text} onChange={event => updateItem(item.id, { text: event.currentTarget.value })} />
                  <ActionIcon variant="subtle" aria-label={`Move item ${index + 1} up`} disabled={!!recovered || index === 0} onClick={() => edit(note => {
                    if (!note.items) return note
                    const items = [...note.items]
                    ;[items[index - 1], items[index]] = [items[index], items[index - 1]]
                    return { ...note, items }
                  })}><Icon icon="lucide:arrow-up" /></ActionIcon>
                  <ActionIcon variant="subtle" color="red" disabled={!!recovered} aria-label={`Remove item ${index + 1}`} onClick={() => edit(note => ({ ...note, items: note.items?.filter(entry => entry.id !== item.id) ?? null }))}><Icon icon="lucide:x" /></ActionIcon>
                </Group>
              ))}
              <Button variant="subtle" size="xs" disabled={!!recovered} onClick={() => edit(note => ({ ...note, items: [...(note.items ?? []), { id: crypto.randomUUID(), text: '', checked: false }] }))}>Add item</Button>
            </Stack>
          )}
          <Group grow align="end">
            <Select label="Color" disabled={!!recovered} data={colors} allowDeselect={false} value={draft.color} onChange={value => { if (value) edit(note => ({ ...note, color: value as StickyColor })) }} />
            <TextInput label="Reminder" disabled={!!recovered} type="datetime-local" value={draft.reminder ? localDateTime(draft.reminder.dueAt) : ''} onChange={event => {
              const value = event.currentTarget.value
              if (!value) {
                edit(note => ({ ...note, reminder: null }))
                return
              }
              const date = new Date(value)
              if (!Number.isNaN(date.getTime())) edit(note => ({ ...note, reminder: { dueAt: date.toISOString(), repeat: note.reminder?.repeat ?? 'none', notifiedAt: null, anchorDay: date.getDate() } }))
            }} />
            <Select label="Repeat" disabled={!!recovered || !draft.reminder} data={['none', 'daily', 'weekly', 'monthly']} value={draft.reminder?.repeat ?? 'none'} allowDeselect={false} onChange={value => {
              if (value) edit(note => ({ ...note, reminder: note.reminder ? { ...note.reminder, repeat: value as StickyRepeat, notifiedAt: null } : null }))
            }} />
          </Group>
          <TagsInput label="Labels" disabled={!!recovered} description="Press Enter to add a label" value={draft.labels} onChange={labels => edit(note => ({ ...note, labels }))} />
          <Group justify="space-between">
            <Text size="sm" fw={500}>Icon</Text>
            <IconifyPicker value={draft.icon} disabled={!!recovered} onChange={icon => edit(note => ({ ...note, icon }))} />
          </Group>
          <Stack gap="xs">
            <Text size="sm" fw={500}>Attachments</Text>
            <StickyMediaPanel
              noteId={initial.id}
              disabled={!!recovered}
              protectedAttachments={protectedContext ? protectedAttachments : undefined}
              onProtectedAttachmentsChange={protectedContext ? updateProtectedAttachments : undefined}
            />
          </Stack>
          {draft.links?.length ? <Stack gap="xs">
            <Text size="sm" fw={500}>Linked items</Text>
            {draft.links.map(link => <Button key={`${link.kind}:${link.id}`} variant="subtle" size="compact-sm" justify="flex-start" onClick={() => navigate(
              link.kind === 'task' ? `/task/${link.id}` : link.kind === 'note' ? `/notes/editor/${link.id}` : `/sticky-notes/note/${link.id}`,
            )}>{link.kind}: {link.title}</Button>)}
            <Button size="xs" variant="subtle" color="red" onClick={() => edit(note => ({ ...note, links: [] }))}>Remove links</Button>
          </Stack> : null}
          {!protectedContext && <Select
            label="Link another sticky note"
            placeholder="Search sticky notes"
            searchable
            clearable
            data={(allNotes ?? []).filter(note => note.id !== initial.id && !note.deletedAt && !note.sealed).map(note => ({
              value: note.id, label: note.title || 'Untitled note',
            }))}
            value={null}
            onChange={targetId => {
              const target = allNotes?.find(note => note.id === targetId)
              if (!target) return
              edit(note => ({
                ...note,
                links: [...(note.links ?? []).filter(link => !(link.kind === 'sticky' && link.id === target.id)), {
                  kind: 'sticky', id: target.id, title: target.title || 'Untitled note',
                }],
              }))
            }}
          />}
          {backlinks && backlinks.length > 0 && <Stack gap="xs">
            <Text size="sm" fw={500}>Linked from</Text>
            {backlinks.map(note => <Button key={note.id} variant="subtle" size="compact-sm" justify="flex-start" onClick={() => navigate(`/sticky-notes/note/${note.id}`)}>{note.title || 'Untitled note'}</Button>)}
          </Stack>}
          <Group justify="space-between">
            <Text size="xs" c={status === 'error' ? 'red' : 'dimmed'} aria-live="polite">
              {status === 'saved' ? remoteStorage ? 'Saved to QuillDB' : 'Saved locally' : status === 'saving' ? 'Saving...' : status === 'dirty' ? 'Unsaved changes' : 'Save failed'}
            </Text>
            <Group gap="xs">
              <Button variant="subtle" disabled={!!recovered} onClick={() => setHistoryOpen(true)}>History</Button>
              {status === 'error' && <Button variant="light" onClick={() => { void flush().catch(() => undefined) }}>Retry</Button>}
              <Button onClick={() => { void close() }}>Close</Button>
            </Group>
          </Group>
        </Stack>
          </Modal.Body>
        </Modal.Content>
      </Modal.Root>
      <Modal opened={historyOpen} onClose={() => setHistoryOpen(false)} title="Note history" size="lg">
        <Stack>
          {(protectedContext ? protectedVersions : versions)?.length === 0 && <Text c="dimmed">No earlier versions yet.</Text>}
          {(protectedContext ? protectedVersions : versions)?.slice().reverse().map(version => (
            <Group key={version.id} justify="space-between" wrap="nowrap">
              <div>
                <Text size="sm">{new Date(version.savedAt).toLocaleString()}</Text>
                <Text size="xs" c="dimmed" lineClamp={2}>
                  {[version.title, version.text, version.items?.map(item => item.text).join(', ')].filter(Boolean).join(' — ') || 'Empty note'}
                </Text>
              </div>
              <Button variant="light" size="xs" onClick={() => {
                edit(note => ({ ...note, title: version.title, text: version.text, items: version.items }))
                setHistoryOpen(false)
              }}>Restore</Button>
            </Group>
          ))}
        </Stack>
      </Modal>
    </>
  )
}
