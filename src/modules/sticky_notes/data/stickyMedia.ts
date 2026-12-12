import { z } from 'zod'
import type { StickyAttachment } from '../domain/stickyNote'

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const MAX_NOTE_MEDIA_BYTES = 30 * 1024 * 1024
export const drawingSchema = z.array(z.object({
  color: z.string().regex(/^#[0-9a-f]{6}$/i), width: z.number().min(1).max(30),
  points: z.array(z.object({ x: z.number().min(0).max(600), y: z.number().min(0).max(360) })).max(10000),
})).max(500)

export const encodedAttachmentSchema = z.object({
  id: z.string().min(1), noteId: z.string().min(1), name: z.string().max(255),
  kind: z.enum(['image', 'audio', 'drawing']), mimeType: z.string(), data: z.string().max(Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 4),
  drawing: drawingSchema.optional(),
})
export type EncodedAttachment = z.infer<typeof encodedAttachmentSchema>

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

export async function encodeAttachment(attachment: StickyAttachment): Promise<EncodedAttachment> {
  const { blob, ...metadata } = attachment
  return { ...metadata, data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) }
}

export function decodeAttachment(value: EncodedAttachment): StickyAttachment {
  const { data, ...metadata } = encodedAttachmentSchema.parse(value)
  const blob = new Blob([base64ToBytes(data)], { type: metadata.mimeType })
  validateAttachment({ ...metadata, blob })
  return { ...metadata, blob }
}

export function validateAttachment(attachment: StickyAttachment): void {
  if (attachment.blob.size > MAX_ATTACHMENT_BYTES) throw new Error('Each attachment must be 10 MB or smaller.')
  const valid = attachment.kind === 'image' ? /^image\/(png|jpeg|webp|gif)$/.test(attachment.mimeType)
    : attachment.kind === 'drawing' ? attachment.mimeType === 'image/png' && !!attachment.drawing
      : /^audio\/(webm|ogg|mp4|mpeg|wav)(;.*)?$/.test(attachment.mimeType)
  if (!valid) throw new Error('Unsupported attachment format.')
  if (attachment.drawing) drawingSchema.parse(attachment.drawing)
}
