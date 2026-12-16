import { useState } from 'react'
import { useStorageLiveQuery as useLiveQuery } from '../../../core/persistence/useStorageLiveQuery'
import { scopedDeviceKey, useStorageState } from '../../../core/persistence/runtime'
import { ActionIcon, Alert, Badge, Box, Button, Card, Checkbox, ColorSwatch, Group, Loader, Menu, Modal, PasswordInput, Select, SimpleGrid, Stack, Text, TextInput, Title, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Icon } from '@iconify/react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { stickyDb } from '../data/stickyDatabase'
import { addTemplate, bulkChangeSticky, changeSticky, completeReminder, createSticky, deleteStickyLabel, permanentlyDeleteSticky, protectSticky, removeTemplate, removeView, renameStickyLabel, saveView, unlockSticky } from '../data/stickyRepository'
import { newStickyNote, noteText, type StickyNote, type StickyTemplate } from '../domain/stickyNote'
import { StickyEditor } from './StickyEditor'
import classes from './StickyNotesScreen.module.css'
import { convertStickyToTask, promoteStickyToNotes } from '../data/appIntegration'
import { StoredIcon } from '../../../core/components/StoredIcon'
import { MarkdownText } from '../../../core/components/MarkdownPreview'
import { folderRepository } from '../../notes/data/repositories'

async function perform(action: () => Promise<void>, success?: string) {
  try {
    await action()
    if (success) notifications.show({ message: success })
  } catch (reason) {
    notifications.show({ color: 'red', title: 'Sticky Notes', message: reason instanceof Error ? reason.message : 'Operation failed.' })
  }
}

function NoteColorSwatch({ color }: { color: string }) {
  return <ColorSwatch size={14} color={color === 'default' ? 'var(--mantine-primary-color-filled)' : `var(--mantine-color-${color}-filled)`} aria-hidden="true" />
}

function NoteCard({
  note,
  open,
  trash,
  selected,
  onSelect,
  onProtect,
  onUnlock,
  onConvertToTask,
  onPromote,
  onFloat,
}: {
  note: StickyNote
  open: () => void
  trash: boolean
  selected: boolean
  onSelect: () => void
  onProtect: () => void
  onUnlock: () => void
  onConvertToTask: () => void
  onPromote: () => void
  onFloat: () => void
}) {
  const update = (change: (note: StickyNote) => StickyNote, message?: string) => {
    void perform(() => changeSticky(note.id, change), message)
  }
  return (
    <Card withBorder className={classes.card} data-color={note.color} p="md">
      {note.icon && <StoredIcon icon={note.icon} size={160} className={classes.backgroundIcon} />}
      {!trash && <UnstyledButton className={classes.cardOpen} onClick={open} aria-label={`Open ${note.title || 'untitled note'}`} aria-describedby={note.items?.length ? `sticky-checklist-${note.id}` : undefined} />}
      <Stack gap="xs" className={classes.cardContent}>
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            {!trash && <Box className={classes.cardActions}><Checkbox aria-label={`Select ${note.title || 'untitled note'}`} disabled={!!note.sealed} checked={selected} onChange={onSelect} /></Box>}
            {note.icon && <StoredIcon icon={note.icon} />}
            <Text fw={600} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{note.title || 'Untitled note'}</Text>
          </Group>
          {!trash && !note.sealed && <ActionIcon className={classes.cardActions} variant="subtle" aria-label={note.pinned ? 'Unpin note' : 'Pin note'} onClick={() => update(current => ({ ...current, pinned: !current.pinned }))}><Icon icon={note.pinned ? 'lucide:pin-off' : 'lucide:pin'} /></ActionIcon>}
        </Group>
        {note.items?.length ? (
          <Box className={classes.checklistPreview}>
            <Stack gap="xs" aria-hidden="true" className={classes.checklistItems}>
              {note.items.slice(0, 5).map(item => (
                <Checkbox key={item.id} size="xs" checked={item.checked} readOnly tabIndex={-1} label={item.text} classNames={{ label: classes.checklistLabel }} />
              ))}
              {note.items.length > 5 && <Text size="xs" c="dimmed">+{note.items.length - 5} more</Text>}
            </Stack>
            <VisuallyHidden id={`sticky-checklist-${note.id}`}>
              {note.items.map(item => `${item.checked ? 'Completed' : 'Not completed'}: ${item.text}`).join('. ')}
            </VisuallyHidden>
          </Box>
        ) : (
          <Box className={classes.preview}>
            <span>{note.items === null ? <MarkdownText value={note.text || 'Empty note'} /> : 'Empty checklist'}</span>
          </Box>
        )}
        {note.labels.length > 0 && <Group gap={4}>{note.labels.map(label => <Badge key={label} variant="light" color="gray">{label}</Badge>)}</Group>}
        {note.reminder && <Text size="xs" c="dimmed">Reminder: {new Date(note.reminder.snoozedUntil ?? note.reminder.dueAt).toLocaleString()}{note.reminder.repeat !== 'none' ? ` · ${note.reminder.repeat}` : ''}{note.reminder.snoozedUntil ? ' · snoozed' : ''}</Text>}
        {trash && note.deletedAt && <Text size="xs" c="dimmed">Deleted {new Date(note.deletedAt).toLocaleString()}</Text>}
        <Group justify="space-between" gap="xs" mt="auto" wrap="nowrap">
          <Text size="xs" c="dimmed">Edited {new Date(note.updatedAt).toLocaleDateString()}</Text>
          <Group gap={2} wrap="nowrap" className={classes.cardActions}>
            {!trash && !note.sealed && <ActionIcon variant="subtle" aria-label={note.favorite ? 'Remove favorite' : 'Add favorite'} onClick={() => update(current => ({ ...current, favorite: !current.favorite }))}><Icon icon={note.favorite ? 'lucide:star-off' : 'lucide:star'} /></ActionIcon>}
            <Menu withinPortal position="bottom-end">
              <Menu.Target><ActionIcon variant="subtle" aria-label={`More actions for ${note.title || 'untitled note'}`}><Icon icon="lucide:more-vertical" /></ActionIcon></Menu.Target>
              <Menu.Dropdown>
                {trash ? (
                  <>
                    <Menu.Item onClick={() => update(current => ({ ...current, deletedAt: null }), 'Note restored')}>Restore</Menu.Item>
                    <Menu.Item color="red" onClick={() => {
                      if (window.confirm('Permanently delete this note and its history?')) void perform(() => permanentlyDeleteSticky(note.id), 'Note permanently deleted')
                    }}>Delete permanently</Menu.Item>
                  </>
                ) : (
                  <>
                    {!note.sealed && <>
                      <Menu.Item onClick={() => update(current => ({ ...current, archived: !current.archived }), note.archived ? 'Note unarchived' : 'Note archived')}>{note.archived ? 'Unarchive' : 'Archive'}</Menu.Item>
                      <Menu.Item onClick={() => {
                      const copy = { ...note, id: crypto.randomUUID(), title: note.title ? `${note.title} (copy)` : '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 0, reminder: null, archived: false, pinned: false, order: Date.now() }
                      void perform(() => createSticky(copy), 'Note duplicated')
                      }}>Duplicate</Menu.Item>
                      <Menu.Item onClick={onConvertToTask}>Convert to task</Menu.Item>
                      <Menu.Item onClick={onPromote}>Promote to Notes…</Menu.Item>
                      <Menu.Item onClick={() => update(current => ({ ...current, favorite: !current.favorite }), note.favorite ? 'Favorite removed' : 'Added to favorites')}>{note.favorite ? 'Remove favorite' : 'Add favorite'}</Menu.Item>
                      <Menu.Item onClick={onFloat}>Keep in floating panel</Menu.Item>
                      <Menu.Item onClick={() => void perform(async () => {
                        await addTemplate({ id: crypto.randomUUID(), name: note.title.trim().slice(0, 60) || 'New template', text: note.text, items: note.items, icon: note.icon })
                      }, 'Template saved')}>Save as template</Menu.Item>
                      <Menu.Item onClick={onProtect}>Protect with password…</Menu.Item>
                    </>}
                    {note.sealed && <Menu.Item onClick={onUnlock}>Unlock & edit…</Menu.Item>}
                    {note.reminder && <>
                      <Menu.Item onClick={() => { void perform(() => completeReminder(note.id), 'Reminder completed') }}>Complete reminder</Menu.Item>
                      <Menu.Item onClick={() => update(current => ({ ...current, reminder: current.reminder ? { ...current.reminder, snoozedUntil: new Date(Date.now() + 60 * 60 * 1000).toISOString(), notifiedAt: null } : null }), 'Reminder snoozed for one hour')}>Snooze one hour</Menu.Item>
                    </>}
                    <Menu.Item color="red" onClick={() => update(current => ({ ...current, deletedAt: new Date().toISOString() }), 'Moved to Trash')}>Move to Trash</Menu.Item>
                  </>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </Stack>
    </Card>
  )
}

export function StickyNotesScreen() {
  const remoteStorage = useStorageState(state => state.status === 'remote')
  const notes = useLiveQuery(() => stickyDb.notes.toArray(), [])
  const templates = useLiveQuery(() => stickyDb.templates.toArray(), [])
  const savedViews = useLiveQuery(() => stickyDb.views.toArray(), [])
  const navigate = useNavigate()
  const location = useLocation()
  const { id, labelId } = useParams()
  const [params, setParams] = useSearchParams()
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [sort, setSort] = useState('updated')
  const [color, setColor] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [protecting, setProtecting] = useState<StickyNote | null>(null)
  const [protectionPassword, setProtectionPassword] = useState('')
  const [protectionConfirmation, setProtectionConfirmation] = useState('')
  const [unlockTarget, setUnlockTarget] = useState<StickyNote | null>(null)
  const [unlockPassword, setUnlockPassword] = useState('')
  const [unlocked, setUnlocked] = useState<Awaited<ReturnType<typeof unlockSticky>> | null>(null)
  const [promoting, setPromoting] = useState<StickyNote | null>(null)
  const [promotionFolder, setPromotionFolder] = useState<string | null>(null)
  const [promotionMove, setPromotionMove] = useState(false)
  const [viewName, setViewName] = useState('')
  const [labelToRename, setLabelToRename] = useState<string | null>(null)
  const [renamedLabel, setRenamedLabel] = useState('')
  const [labelManagerOpened, setLabelManagerOpened] = useState(false)
  const path = location.pathname
  const trash = path === '/sticky-notes/trash'
  const archive = path === '/sticky-notes/archive'
  const favorites = path === '/sticky-notes/favorites'
  const reminders = path === '/sticky-notes/reminders'
  const query = params.get('q') ?? ''
  const folders = useLiveQuery(async () => (await folderRepository.getAllFolders()).filter(folder => !folder.isDeleted), [])
  const unlockedContext = unlocked?.note.id === id ? unlocked : null
  const unlockedNote = unlockedContext?.note ?? null
  const labels = [...new Set((notes ?? []).filter(note => !note.deletedAt).flatMap(note => note.labels))].sort((a, b) => a.localeCompare(b))
  const selectedNote = id ? notes?.find(note => note.id === id) : undefined
  const visible = (notes ?? []).filter(note => {
    if (trash !== !!note.deletedAt) return false
    if (!trash && archive !== note.archived && !reminders && !favorites && !labelId) return false
    if (!trash && !archive && note.archived && !reminders && !favorites && !labelId) return false
    if (favorites && (!note.favorite || note.archived)) return false
    if (reminders && !note.reminder) return false
    if (labelId && (!note.labels.includes(labelId) || note.archived)) return false
    if (color && note.color !== color) return false
    return query.trim().toLowerCase().split(/\s+/).every(term => noteText(note).toLowerCase().includes(term))
  }).sort((a, b) => Number(b.pinned) - Number(a.pinned) ||
    (sort === 'title' ? a.title.localeCompare(b.title) : sort === 'created' ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt)))

  const create = (checklist: boolean) => {
    const note = newStickyNote(checklist ? [{ id: crypto.randomUUID(), text: '', checked: false }] : null)
    void perform(async () => { await createSticky(note); navigate(`/sticky-notes/note/${note.id}`) })
  }

  const createFromTemplate = async (template: StickyTemplate) => {
    const note = newStickyNote(template.items?.map(item => ({ ...item, id: crypto.randomUUID() })) ?? null)
    note.title = template.name
    note.text = template.text
    if (template.icon !== undefined) note.icon = template.icon
    await createSticky(note)
    navigate(`/sticky-notes/note/${note.id}`)
  }

  const createFromQuery = (savedQuery: string) => {
    const next = new URLSearchParams(params)
    if (savedQuery) next.set('q', savedQuery)
    else next.delete('q')
    setParams(next)
  }

  const toggleSelected = (noteId: string) => setSelectedIds(current =>
    current.includes(noteId) ? current.filter(id => id !== noteId) : [...current, noteId])

  const bulkAction = (action: 'archive' | 'trash') => {
    void perform(async () => {
      await bulkChangeSticky(selectedIds, action)
      setSelectedIds([])
    }, action === 'archive' ? 'Notes archived' : 'Notes moved to Trash')
  }

  const handleUnlock = async () => {
    const target = unlockTarget ?? selectedNote
    if (!target?.sealed) return
    try {
      const unlockedNote = await unlockSticky(target, unlockPassword)
      setUnlocked(unlockedNote)
      setUnlockTarget(null)
      setUnlockPassword('')
      if (id !== target.id) navigate(`/sticky-notes/note/${target.id}`)
    } catch (reason) {
      notifications.show({ color: 'red', title: 'Unable to unlock note', message: reason instanceof Error ? reason.message : 'Check the password and try again.' })
    }
  }

  const createTask = (note: StickyNote) => {
    void perform(async () => {
      const taskId = await convertStickyToTask(note)
      navigate(`/task/${taskId}`)
    }, 'Task created and linked')
  }

  const openPromotion = (note: StickyNote) => {
    setPromoting(note)
    setPromotionFolder(folders?.[0]?.id ?? null)
    setPromotionMove(false)
  }

  const confirmPromotion = () => {
    if (!promoting || !promotionFolder) return
    void perform(async () => {
      const noteId = await promoteStickyToNotes(promoting, promotionFolder, promotionMove)
      setPromoting(null)
      navigate(`/notes/editor/${noteId}`)
    }, 'Promoted to Notes')
  }

  const setFloating = (note: StickyNote) => {
    try {
      localStorage.setItem(scopedDeviceKey('sticky-floating-note'), note.id)
      window.dispatchEvent(new Event('sticky-floating-change'))
      notifications.show({ message: 'Sticky note added to the floating panel.' })
    } catch (reason) {
      notifications.show({ color: 'red', message: reason instanceof Error ? reason.message : 'Could not open the floating panel.' })
    }
  }

  const heading = trash ? 'Trash' : archive ? 'Archive' : favorites ? 'Favorites' : reminders ? 'Reminders' : labelId ? `Label: ${labelId}` : 'Sticky Notes'

  return (
    <Box>
      <Stack gap="md">
        <Group justify="space-between">
          <div><Title order={2}>{heading}</Title><Text size="sm" c="dimmed">{remoteStorage ? 'Private notes saved in your QuillDB workspace' : 'Private notes saved in this browser'}</Text></div>
          <Group>
            <Menu>
              <Menu.Target><Button variant="light" leftSection={<Icon icon="lucide:copy-plus" />}>Templates</Button></Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Start from a template</Menu.Label>
                {templates?.map(template => <Menu.Item key={template.id} onClick={() => { void perform(() => createFromTemplate(template)) }}>{template.name}</Menu.Item>)}
                {!templates?.length && <Menu.Item disabled>No saved templates yet</Menu.Item>}
                <Menu.Divider />
                {templates?.map(template => <Menu.Item key={`delete-${template.id}`} color="red" onClick={() => { void perform(() => removeTemplate(template.id), 'Template deleted') }}>Delete “{template.name}”</Menu.Item>)}
              </Menu.Dropdown>
            </Menu>
            <Button variant="light" onClick={() => create(true)} leftSection={<Icon icon="lucide:list-checks" />}>Checklist</Button>
            <Button onClick={() => create(false)} leftSection={<Icon icon="lucide:plus" />}>New note</Button>
          </Group>
        </Group>
        {trash && <Alert color="orange">Notes in Trash are permanently deleted after seven days when the app is open.</Alert>}
        {reminders && <Alert color="blue" title="Reminder delivery">
          Reminders are checked while AppZ is open. Browser notifications require permission; delivery while the app is closed is not supported. Archived notes can have reminders.
          <Group mt="xs"><Button size="xs" variant="light" onClick={() => {
            if (!('Notification' in window)) {
              notifications.show({ color: 'red', message: 'This browser does not support notifications.' })
              return
            }
            void Notification.requestPermission().then(permission => {
              notifications.show({ color: permission === 'granted' ? 'green' : 'orange', message: permission === 'granted' ? 'Browser notifications enabled.' : 'Browser notification permission was not granted.' })
            }).catch(reason => {
              notifications.show({ color: 'red', message: reason instanceof Error ? reason.message : 'Could not request notification permission.' })
            })
          }}>Enable browser notifications</Button></Group>
        </Alert>}
        <Card withBorder p="md" component="section" aria-labelledby="sticky-filters-title">
          <Stack gap="sm">
            <Group gap="xs">
              <Icon icon="lucide:filter" aria-hidden="true" />
              <Title order={3} size="sm" id="sticky-filters-title">Filters</Title>
            </Group>
            <Group align="end">
              <TextInput label="Search notes" placeholder="Search title, text, checklist or labels" value={query} onChange={event => {
                const next = new URLSearchParams(params)
                if (event.currentTarget.value) next.set('q', event.currentTarget.value)
                else next.delete('q')
                setParams(next, { replace: true })
              }} style={{ flex: '1 1 240px' }} />
              <Select
                label="Color"
                placeholder="All colors"
                clearable
                value={color}
                onChange={setColor}
                data={['default', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'pink'].map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))}
                leftSection={color ? <NoteColorSwatch color={color} /> : undefined}
                leftSectionPointerEvents="none"
                renderOption={({ option, checked }) => (
                  <Group gap="xs" wrap="nowrap" w="100%">
                    <NoteColorSwatch color={option.value} />
                    <Text size="sm">{option.label}</Text>
                    {checked && <Icon icon="lucide:check" style={{ marginLeft: 'auto' }} aria-hidden="true" />}
                  </Group>
                )}
              />
              <Select label="Sort" value={sort} allowDeselect={false} onChange={value => { if (value) setSort(value) }} data={[{ value: 'updated', label: 'Recently edited' }, { value: 'created', label: 'Recently created' }, { value: 'title', label: 'Title' }]} />
              <ActionIcon variant="light" size="lg" aria-label={layout === 'grid' ? 'Switch to list view' : 'Switch to grid view'} onClick={() => setLayout(layout === 'grid' ? 'list' : 'grid')}><Icon icon={layout === 'grid' ? 'lucide:list' : 'lucide:layout-grid'} /></ActionIcon>
              {!!query && <Button variant="light" onClick={() => setViewName(query)}>Save search</Button>}
              <Menu>
                <Menu.Target><ActionIcon variant="light" size="lg" aria-label="Saved searches"><Icon icon="lucide:bookmark" /></ActionIcon></Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>Saved searches</Menu.Label>
                  {savedViews?.map(view => (
                    <Menu.Item key={view.id} rightSection={<ActionIcon size="xs" color="red" variant="subtle" aria-label={`Delete ${view.name}`} onClick={event => {
                      event.stopPropagation()
                      void perform(() => removeView(view.id), 'Saved search deleted')
                    }}><Icon icon="lucide:x" /></ActionIcon>} onClick={() => createFromQuery(view.query)}>
                      {view.name}
                    </Menu.Item>
                  ))}
                  {!savedViews?.length && <Menu.Item disabled>No saved searches</Menu.Item>}
                </Menu.Dropdown>
              </Menu>
              <Button variant="subtle" onClick={() => setLabelManagerOpened(true)}>Manage labels</Button>
            </Group>
            {labels.length > 0 && <Group gap="xs"><Text size="sm" c="dimmed">Labels:</Text>{labels.map(label => <Badge key={label} component="button" style={{ cursor: 'pointer' }} onClick={() => navigate(`/sticky-notes/label/${encodeURIComponent(label)}`)}>{label}</Badge>)}</Group>}
            {!trash && visible.length > 0 && <Group>
              <Checkbox label="Select all visible" checked={visible.length > 0 && visible.every(note => selectedIds.includes(note.id))} indeterminate={visible.some(note => selectedIds.includes(note.id)) && !visible.every(note => selectedIds.includes(note.id))} onChange={event => setSelectedIds(event.currentTarget.checked ? visible.filter(note => !note.sealed).map(note => note.id) : [])} />
              {selectedIds.length > 0 && <>
                <Text size="sm">{selectedIds.length} selected</Text>
                <Button size="xs" variant="light" onClick={() => bulkAction('archive')}>Archive</Button>
                <Button size="xs" color="red" variant="light" onClick={() => bulkAction('trash')}>Move to Trash</Button>
                <Button size="xs" variant="subtle" onClick={() => setSelectedIds([])}>Clear</Button>
              </>}
            </Group>}
          </Stack>
        </Card>
        {notes === undefined ? <Loader /> : visible.length === 0 ? <Text c="dimmed" py="xl">No notes here yet.</Text> : (
          (trash ? [{ title: '', notes: visible }] : [
            { title: 'Pinned', notes: visible.filter(note => note.pinned) },
            { title: 'Other notes', notes: visible.filter(note => !note.pinned) },
          ]).filter(section => section.notes.length > 0).map(section => (
            <Stack key={section.title} gap="sm">
              {section.title && <Text size="sm" fw={600}>{section.title}</Text>}
              <SimpleGrid cols={layout === 'list' ? 1 : { base: 1, sm: 2, lg: 3, xl: 4 }} spacing="md">
                {section.notes.map(note => <NoteCard
                  key={note.id}
                  note={note}
                  trash={trash}
                  selected={selectedIds.includes(note.id)}
                  onSelect={() => toggleSelected(note.id)}
                  onProtect={() => { setProtectionPassword(''); setProtectionConfirmation(''); setProtecting(note) }}
                  onUnlock={() => { setUnlockTarget(note); setUnlockPassword('') }}
                  onConvertToTask={() => createTask(note)}
                  onPromote={() => openPromotion(note)}
                  onFloat={() => setFloating(note)}
                  open={() => {
                    if (!trash) navigate(`/sticky-notes/note/${note.id}`, { state: { returnTo: location.pathname + location.search } })
                  }}
                />)}
              </SimpleGrid>
            </Stack>
          ))
        )}
      </Stack>
      {id && notes && (selectedNote && !selectedNote.deletedAt && (!selectedNote.sealed || unlockedNote)
        ? <StickyEditor
          key={selectedNote.id}
          initial={unlockedNote ?? selectedNote}
          protectedContext={unlockedContext ? { password: unlockedContext.password, attachments: unlockedContext.attachments, versions: unlockedContext.versions } : undefined}
          onClose={() => {
          setUnlocked(null)
          const returnTo = (location.state as { returnTo?: string } | null)?.returnTo
          navigate(returnTo?.startsWith('/sticky-notes') && !returnTo.startsWith('/sticky-notes/note/') ? returnTo : '/sticky-notes', { replace: true })
        }} />
        : selectedNote?.sealed && !unlockedNote
          ? <Alert color="orange" title="Protected note">Unlock this note to view or edit it.</Alert>
          : <Alert color="red" title="Note not found">This note may have been deleted. <Button variant="subtle" onClick={() => navigate('/sticky-notes')}>Return to notes</Button></Alert>)}
      <Modal opened={!!protecting} onClose={() => setProtecting(null)} title="Protect note">
        <Stack>
          <Alert color="orange">Use a strong password and keep it safe. There is no password recovery. Your note text, labels, links, icon, reminder, history, and attachments are encrypted on this device.</Alert>
          <PasswordInput label="Password (at least 10 characters)" value={protectionPassword} onChange={event => setProtectionPassword(event.currentTarget.value)} />
          <PasswordInput label="Confirm password" value={protectionConfirmation} onChange={event => setProtectionConfirmation(event.currentTarget.value)} />
          <Button disabled={!protecting || protectionPassword.length < 10 || protectionPassword !== protectionConfirmation} onClick={() => {
            if (!protecting) return
            void perform(async () => {
              await protectSticky(protecting.id, protectionPassword)
              setProtecting(null)
              setProtectionPassword('')
              setProtectionConfirmation('')
            }, 'Note protected on this device')
          }}>Protect note</Button>
        </Stack>
      </Modal>
      <Modal opened={!!(unlockTarget || (selectedNote?.sealed && !unlockedNote))} onClose={() => {
        setUnlockTarget(null)
        if (selectedNote?.sealed && !unlockedNote) navigate('/sticky-notes')
      }} title="Unlock protected note">
        <Stack>
          <Alert color="orange">The password is not stored. Closing the editor locks the note again; keep your password for future access.</Alert>
          <PasswordInput label="Password" value={unlockPassword} onChange={event => setUnlockPassword(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void handleUnlock() }} />
          <Button onClick={() => { void handleUnlock() }}>Unlock</Button>
        </Stack>
      </Modal>
      <Modal opened={!!promoting} onClose={() => setPromoting(null)} title="Promote sticky to Notes">
        <Stack>
          <Select label="Destination folder" placeholder="Choose a Notes folder" data={folders?.map(folder => ({ value: folder.id, label: folder.name })) ?? []} value={promotionFolder} onChange={setPromotionFolder} />
          <Checkbox label="Move instead of copy (archive this sticky after promotion)" checked={promotionMove} onChange={event => setPromotionMove(event.currentTarget.checked)} />
          <Button disabled={!promotionFolder} onClick={confirmPromotion}>Promote</Button>
        </Stack>
      </Modal>
      <Modal opened={!!viewName} onClose={() => setViewName('')} title="Save search">
        <Stack>
          <TextInput label="Search name" value={viewName} onChange={event => setViewName(event.currentTarget.value)} />
          <Button disabled={!viewName.trim()} onClick={() => { void perform(async () => {
            await saveView({ id: crypto.randomUUID(), name: viewName.trim(), query })
            setViewName('')
          }, 'Search saved') }}>Save</Button>
        </Stack>
      </Modal>
      <Modal opened={labelManagerOpened} onClose={() => setLabelManagerOpened(false)} title="Manage labels">
        <Stack>
          {!labels.length && <Text c="dimmed">Labels you add to notes will appear here.</Text>}
          {labels.map(label => <Group key={label} wrap="nowrap">
            <TextInput aria-label={`Rename label ${label}`} value={labelToRename === label ? renamedLabel : label} onFocus={() => { setLabelToRename(label); setRenamedLabel(label) }} onChange={event => setRenamedLabel(event.currentTarget.value)} style={{ flex: 1 }} />
            <Button size="xs" variant="light" disabled={!renamedLabel.trim() || renamedLabel === label} onClick={() => { void perform(async () => {
              await renameStickyLabel(label, renamedLabel)
              setLabelToRename(null)
            }, 'Label renamed') }}>Rename</Button>
            <ActionIcon color="red" variant="subtle" aria-label={`Delete label ${label}`} onClick={() => { void perform(() => deleteStickyLabel(label), 'Label removed from notes') }}><Icon icon="lucide:trash-2" /></ActionIcon>
          </Group>)}
        </Stack>
      </Modal>
    </Box>
  )
}
