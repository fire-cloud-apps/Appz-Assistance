import type { StickyAttachment, StickyNote, StickyVersion } from '../domain/stickyNote'
import { base64ToBytes, bytesToBase64, decodeAttachment, encodeAttachment, type EncodedAttachment } from './stickyMedia'

interface ProtectedPayload {
  content: Pick<StickyNote, 'title' | 'text' | 'items' | 'labels' | 'color' | 'pinned' | 'favorite' | 'archived' | 'reminder' | 'icon' | 'links'>
  attachments: EncodedAttachment[]
  versions: StickyVersion[]
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (password.length < 10) throw new Error('Use a password with at least 10 characters.')
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function sealPayload(payload: ProtectedPayload, password: string): Promise<{ version: 1; salt: string; iv: string; ciphertext: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(payload)))
  return { version: 1, salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) }
}

export async function openPayload(sealed: NonNullable<StickyNote['sealed']>, password: string): Promise<ProtectedPayload> {
  try {
    if (sealed.version !== 1) throw new Error('Unsupported encrypted note version.')
    const key = await deriveKey(password, base64ToBytes(sealed.salt))
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(sealed.iv) }, key, base64ToBytes(sealed.ciphertext))
    const payload = JSON.parse(decoder.decode(plaintext)) as ProtectedPayload
    if (!payload.content || !Array.isArray(payload.attachments) || !Array.isArray(payload.versions)) throw new Error('Invalid protected note.')
    return payload
  } catch (reason) {
    if (reason instanceof Error && (reason.message.startsWith('Use a password') || reason.message.startsWith('Unsupported') || reason.message.startsWith('Invalid protected'))) throw reason
    throw new Error('Could not unlock this note. Check the password or restore the original backup.')
  }
}

export async function createProtectedPayload(
  note: StickyNote,
  password: string,
  attachments: StickyAttachment[],
  versions: StickyVersion[],
): Promise<NonNullable<StickyNote['sealed']>> {
  return sealPayload({
    content: {
      title: note.title, text: note.text, items: note.items, labels: note.labels, color: note.color,
      pinned: note.pinned, favorite: note.favorite, archived: note.archived, reminder: note.reminder,
      icon: note.icon, links: note.links,
    },
    attachments: await Promise.all(attachments.map(encodeAttachment)),
    versions,
  }, password)
}

export function restoreProtectedPayload(note: StickyNote, payload: ProtectedPayload): { note: StickyNote; attachments: StickyAttachment[] } {
  return {
    note: { ...note, ...payload.content, sealed: null },
    attachments: payload.attachments.map(decodeAttachment),
  }
}
