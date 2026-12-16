import { useEffect, useRef, useState } from 'react'
import { Alert, Modal, Text, TextInput, TagsInput, Button, Stack, Group, Switch, ColorInput } from '@mantine/core'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Note } from '../../data/models/Note'
import { useCreateNote, useUpdateNote, useNoteById } from '../hooks/useNoteQueries'
import { useAuthUser } from '../../../../core/auth/useAuthUser'
import { NoteEditor } from './NoteEditor'
import { IconifyPicker } from '../../../../core/components/IconifyPicker'
import type { StoredIconData } from '../../../../core/components/StoredIcon'

const noteSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Max 200 characters'),
  content: z.string().max(50000, 'Max 50000 characters').optional(),
  tags: z.array(z.string().max(30)).max(10).optional(),
  isPinned: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
})

type NoteFormData = z.infer<typeof noteSchema>

interface CreateNoteModalProps {
  opened: boolean
  onClose: () => void
  folderId: string
  noteId?: string | null
}

export function CreateNoteModal({ 
  opened, 
  onClose, 
  folderId,
  noteId = null 
}: CreateNoteModalProps) {
  const isEditing = !!noteId
  const createNote = useCreateNote()
  const updateNote = useUpdateNote()
  const { data: existingNote, isLoading: noteLoading, isError: noteError } = useNoteById(noteId ?? '')
  const [color, setColor] = useState<string | undefined>(undefined)
  const [icon, setIcon] = useState<StoredIconData | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [contentHtml, setContentHtml] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const initialized = useRef(false)
  const { profile } = useAuthUser()

  const { register, control, handleSubmit, formState: { errors }, reset, setValue } = useForm<NoteFormData>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      title: '',
      content: '',
      isPinned: false,
      isFavorite: false,
    }
  })
  const title = useWatch({ control, name: 'title' })

  useEffect(() => {
    if (!opened) {
      initialized.current = false
    } else if (!initialized.current && (!isEditing || existingNote)) {
      reset(existingNote && isEditing ? {
        title: existingNote.title, content: existingNote.content,
        isPinned: existingNote.isPinned, isFavorite: existingNote.isFavorite,
      } : undefined)
      setContentHtml(existingNote && isEditing ? existingNote.contentHtml ?? '' : '')
      setIcon(existingNote && isEditing ? existingNote.icon ?? null : null)
      setColor(existingNote && isEditing ? existingNote.color : undefined)
      setTags(existingNote && isEditing ? existingNote.tags ?? [] : [])
      setSaveError(null)
      initialized.current = true
    }
  }, [opened, reset, existingNote, isEditing])

  const onSubmit = async (data: NoteFormData) => {
    setSaveError(null)
    try {
      if (isEditing) {
        if (!existingNote) throw new Error('The note could not be loaded.')
        await updateNote.mutateAsync({
          ...existingNote,
          id: noteId,
          folderId,
          title: data.title,
          icon,
          content: data.content || '',
          contentHtml,
          tags,
          color,
          isPinned: data.isPinned || false,
          isFavorite: data.isFavorite || false,
          updatedAt: new Date().toISOString(),
        })
      } else {
        const now = new Date().toISOString()
        const newNote: Note = {
          id: crypto.randomUUID(),
          folderId,
          title: data.title,
          icon,
          content: data.content || '',
          contentHtml,
          tags,
          color,
          isPinned: data.isPinned || false,
          isFavorite: data.isFavorite || false,
          createdAt: now,
          updatedAt: now,
          isDeleted: false,
          sync: false,
          userId: profile?.id ?? '',
        }
        await createNote.mutateAsync(newNote)
      }
      reset()
      setColor(undefined)
      setTags([])
      onClose()
    } catch (error) {
      console.error('Failed to save note:', error)
      setSaveError(error instanceof Error ? error.message : 'Could not save note.')
    }
  }

  return (
    <Modal 
      opened={opened} 
      onClose={onClose} 
      title={isEditing ? 'Edit Note' : 'Create Note'}
      size="xl"
    >
      <form onSubmit={handleSubmit(onSubmit)}>
        <Stack gap="md">
          {isEditing && noteLoading && <Text size="sm">Loading note...</Text>}
          {isEditing && noteError && <Alert color="red" role="alert">Could not load note.</Alert>}
          {saveError && <Alert color="red" role="alert">{saveError}</Alert>}
          <Group wrap="nowrap" gap="xs" align="flex-end">
            <IconifyPicker compact value={icon} onChange={setIcon} />
            <TextInput
              label="Title"
              placeholder="Enter note title"
              {...register('title')}
              error={errors.title?.message}
              style={{ flex: 1, minWidth: 0 }}
            />
          </Group>
          <Controller
            control={control}
            name="content"
            render={({ field }) => (
              opened && (!isEditing || !!existingNote) ? <NoteEditor
                content={field.value ?? ''}
                title={title}
                html={contentHtml}
                onChange={(text, html) => { field.onChange(text); setContentHtml(html) }}
                label="Content"
                placeholder="Enter note content (optional)"
                stickyOffset="0px"
              /> : <></>
            )}
          />
          {errors.content?.message && <Text size="sm" c="red" role="alert">{errors.content.message}</Text>}
          <TagsInput
            label="Tags"
            placeholder="Add tags (press Enter)"
            value={tags}
            onChange={setTags}
            maxTags={10}
          />
          <ColorInput
            label="Color"
            placeholder="Select color (optional)"
            value={color}
            onChange={setColor}
          />
          <Group grow>
            <Switch
              label="Pin to top"
              {...register('isPinned')}
              onChange={(e) => setValue('isPinned', e.currentTarget.checked)}
            />
            <Switch
              label="Favorite"
              {...register('isFavorite')}
              onChange={(e) => setValue('isFavorite', e.currentTarget.checked)}
            />
          </Group>
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={createNote.isPending || updateNote.isPending} disabled={isEditing && !existingNote}>
              {isEditing ? 'Update' : 'Create'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
