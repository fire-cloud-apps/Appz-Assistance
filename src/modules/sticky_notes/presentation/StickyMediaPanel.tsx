import { useEffect, useRef, useState } from 'react'
import { useStorageLiveQuery as useLiveQuery } from '../../../core/persistence/useStorageLiveQuery'
import { ActionIcon, Button, Group, Image, Loader, Modal, Stack, Text, UnstyledButton } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Icon } from '@iconify/react'
import { stickyDb } from '../data/stickyDatabase'
import { MAX_ATTACHMENT_BYTES, MAX_NOTE_MEDIA_BYTES, validateAttachment } from '../data/stickyMedia'
import { removeAttachment, saveAttachment } from '../data/stickyRepository'
import type { DrawingStroke, StickyAttachment } from '../domain/stickyNote'
import classes from './StickyNotesScreen.module.css'

function useAttachmentUrl(blob: Blob): string {
  const [url] = useState(() => URL.createObjectURL(blob))
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return url
}

function AttachmentPreview({ attachment, onRemove }: { attachment: StickyAttachment; onRemove: () => void }) {
  const url = useAttachmentUrl(attachment.blob)
  const [previewOpened, setPreviewOpened] = useState(false)
  return (
    <Group justify="space-between" wrap="nowrap">
      {attachment.kind === 'image' || attachment.kind === 'drawing'
        ? <>
            <UnstyledButton aria-label={`Preview ${attachment.name}`} onClick={() => setPreviewOpened(true)} style={{ cursor: 'zoom-in' }}>
              <Image src={url} alt={attachment.name} w={120} h={80} fit="contain" />
            </UnstyledButton>
            <Modal.Root opened={previewOpened} onClose={() => setPreviewOpened(false)} size="auto" centered zIndex={400}>
              <Modal.Overlay />
              <Modal.Content>
                <Modal.Header>
                  <Modal.Title>{attachment.name}</Modal.Title>
                  <Modal.CloseButton aria-label="Close image preview" />
                </Modal.Header>
                <Modal.Body>
                  <Image src={url} alt={attachment.name} fit="contain" mah="75vh" maw="90vw" />
                </Modal.Body>
              </Modal.Content>
            </Modal.Root>
          </>
        : <Group><Icon icon="lucide:audio-lines" /><audio controls preload="metadata" src={url} /></Group>}
      <Text size="xs" lineClamp={1}>{attachment.name}</Text>
      <ActionIcon color="red" variant="subtle" aria-label={`Remove ${attachment.name}`} onClick={onRemove}><Icon icon="lucide:trash-2" /></ActionIcon>
    </Group>
  )
}

export function StickyMediaPanel({
  noteId,
  disabled = false,
  protectedAttachments,
  onProtectedAttachmentsChange,
}: {
  noteId: string
  disabled?: boolean
  protectedAttachments?: StickyAttachment[]
  onProtectedAttachmentsChange?: (attachments: StickyAttachment[]) => void
}) {
  const storedAttachments = useLiveQuery(() => stickyDb.attachments.where('noteId').equals(noteId).toArray(), [noteId])
  const attachments = protectedAttachments ?? storedAttachments
  const fileInput = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<DrawingStroke[]>([])
  const activeStroke = useRef<DrawingStroke | null>(null)
  const [drawingOpened, setDrawingOpened] = useState(false)
  const [recording, setRecording] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])

  useEffect(() => () => {
    recorder.current?.stop()
    stream.current?.getTracks().forEach(track => track.stop())
  }, [])

  const add = async (attachment: StickyAttachment): Promise<boolean> => {
    try {
      validateAttachment(attachment)
      if (onProtectedAttachmentsChange) {
        const current = protectedAttachments ?? []
        const nextSize = current.reduce((total, file) => total + file.blob.size, 0) + attachment.blob.size
        if (nextSize > MAX_NOTE_MEDIA_BYTES) throw new Error('Each note can use up to 30 MB of attachments.')
        onProtectedAttachmentsChange([...current, attachment])
      } else {
        await saveAttachment(attachment)
      }
      return true
    } catch (reason) {
      notifications.show({ color: 'red', title: 'Attachment not saved', message: reason instanceof Error ? reason.message : 'Could not save this attachment.' })
      return false
    }
  }

  const redraw = () => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, 600, 360)
    for (const stroke of [...strokes.current, ...(activeStroke.current ? [activeStroke.current] : [])]) {
      if (!stroke.points.length) continue
      context.beginPath()
      context.strokeStyle = stroke.color
      context.lineWidth = stroke.width
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.moveTo(stroke.points[0].x, stroke.points[0].y)
      for (const point of stroke.points.slice(1)) context.lineTo(point.x, point.y)
      context.stroke()
    }
  }

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notifications.show({ color: 'red', message: 'Audio recording is not supported by this browser.' })
      return
    }
    try {
      const currentStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.current = currentStream
      const supportedType = ['audio/webm', 'audio/ogg', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type))
      const currentRecorder = supportedType ? new MediaRecorder(currentStream, { mimeType: supportedType }) : new MediaRecorder(currentStream)
      recorder.current = currentRecorder
      chunks.current = []
      currentRecorder.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data) }
      currentRecorder.onerror = event => {
        console.error('Audio recording failed:', event)
        notifications.show({ color: 'red', message: 'Audio recording failed.' })
        currentStream.getTracks().forEach(track => track.stop())
        stream.current = null
        setRecording(false)
      }
      currentRecorder.onstop = () => {
        const type = currentRecorder.mimeType || 'audio/webm'
        const blob = new Blob(chunks.current, { type })
        currentStream.getTracks().forEach(track => track.stop())
        stream.current = null
        setRecording(false)
        if (blob.size > MAX_ATTACHMENT_BYTES) {
          notifications.show({ color: 'red', message: 'Recording exceeds the 10 MB per-attachment limit.' })
          return
        }
        void add({ id: crypto.randomUUID(), noteId, name: `Recording ${new Date().toLocaleString()}`, kind: 'audio', mimeType: type, blob })
      }
      currentRecorder.start(500)
      setRecording(true)
    } catch (reason) {
      console.error('Microphone access failed:', reason)
      notifications.show({ color: 'red', title: 'Microphone unavailable', message: reason instanceof Error ? reason.message : 'Allow microphone access and try again.' })
    }
  }

  const saveDrawing = () => {
    const element = canvas.current
    if (!element || strokes.current.length === 0) return
    element.toBlob(blob => {
      if (!blob) {
        notifications.show({ color: 'red', message: 'Could not save this drawing.' })
        return
      }
      void add({
        id: crypto.randomUUID(), noteId, name: 'Drawing', kind: 'drawing',
        mimeType: 'image/png', blob, drawing: strokes.current,
      }).then(saved => { if (saved) setDrawingOpened(false) })
    }, 'image/png')
  }

  return (
    <Stack gap="xs">
      <Group>
        <Button size="xs" variant="light" disabled={disabled} onClick={() => fileInput.current?.click()} leftSection={<Icon icon="lucide:image-plus" />}>Add image</Button>
        <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => {
          const file = event.currentTarget.files?.[0]
          if (file) void add({ id: crypto.randomUUID(), noteId, name: file.name, kind: 'image', mimeType: file.type, blob: file })
          event.currentTarget.value = ''
        }} />
        <Button size="xs" variant="light" disabled={disabled} onClick={() => { strokes.current = []; setDrawingOpened(true) }} leftSection={<Icon icon="lucide:pen-line" />}>Draw</Button>
        {!recording
          ? <Button size="xs" variant="light" disabled={disabled} onClick={() => { void startRecording() }} leftSection={<Icon icon="lucide:mic" />}>Record audio</Button>
          : <Button size="xs" color="red" onClick={() => recorder.current?.stop()} leftSection={<Icon icon="lucide:square" />}>Stop recording</Button>}
      </Group>
      {attachments === undefined && <Loader size="xs" />}
      {attachments?.map(attachment => <AttachmentPreview key={attachment.id} attachment={attachment} onRemove={() => {
        if (onProtectedAttachmentsChange) {
          onProtectedAttachmentsChange(protectedAttachments?.filter(file => file.id !== attachment.id) ?? [])
        } else {
          void removeAttachment(attachment.id).catch(reason => notifications.show({ color: 'red', message: reason instanceof Error ? reason.message : 'Could not remove attachment.' }))
        }
      }} />)}
      <Modal opened={drawingOpened} onClose={() => setDrawingOpened(false)} title="Draw a note" size="lg">
        <Stack>
          <canvas
            ref={canvas} width={600} height={360} className={classes.drawingCanvas}
            aria-label="Drawing area"
            onPointerDown={event => {
              const rect = event.currentTarget.getBoundingClientRect()
              event.currentTarget.setPointerCapture(event.pointerId)
              const color = getComputedStyle(event.currentTarget).getPropertyValue('--mantine-color-blue-7').trim()
              activeStroke.current = { color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#228be6', width: 4, points: [{ x: (event.clientX - rect.left) * 600 / rect.width, y: (event.clientY - rect.top) * 360 / rect.height }] }
              redraw()
            }}
            onPointerMove={event => {
              if (!activeStroke.current) return
              const rect = event.currentTarget.getBoundingClientRect()
              activeStroke.current.points.push({ x: (event.clientX - rect.left) * 600 / rect.width, y: (event.clientY - rect.top) * 360 / rect.height })
              redraw()
            }}
            onPointerUp={() => {
              if (activeStroke.current) strokes.current.push(activeStroke.current)
              activeStroke.current = null
              redraw()
            }}
            onPointerCancel={() => { activeStroke.current = null }}
          />
          <Group justify="space-between">
            <Button variant="subtle" onClick={() => { strokes.current = strokes.current.slice(0, -1); redraw() }}>Undo stroke</Button>
            <Button onClick={saveDrawing} disabled={!strokes.current.length}>Save drawing</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}
