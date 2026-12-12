# Sticky Notes

Sticky Notes is a local-first capture and organization module, shown below Task Manager. It uses its own IndexedDB database and Mantine-based UI; it does not change the existing Notes database.

## Features

- Plain-text notes and checklists with automatic saves, conflict detection, per-tab draft recovery, and text/checklist history.
- Pinning, favorites, color, labels, search, grid/list layouts, duplication, archive, Trash, bulk archive/Trash, and saved searches.
- Daily, weekly, and monthly reminders, completion, snooze, and optional browser notifications.
- Iconify icon search and per-note icon selection. The selected, sanitized SVG is saved with the note, shown beside its title in list view, and used as a subtle card background.
- Image attachments, a simple drawing canvas, and audio recording/playback. Attachments are limited to 10 MB each and 30 MB per note.
- Reusable user-created templates, sticky-to-sticky links with backlinks, and conversion to a Task Manager task or promotion to the existing Notes module.
- A dashboard summary, global quick-capture action, and a floating note panel.
- Optional password protection using PBKDF2-derived AES-GCM encryption. Protected note content, history, icon, links, and attachments are encrypted together. Passwords are not stored and cannot be recovered; protected notes do not use plaintext session draft recovery.
- Versioned JSON backup and import, including attachments and protected notes.

Iconify search sends only the search term to Iconify. Selected SVG markup is sanitized before storage and rendering. Icons already saved on notes work offline; searching and selecting new icons requires a network connection.

## Data, privacy, and limitations

Notes and settings remain in this browser; there is no Sticky Notes backend sync or cross-device collaboration. Clearing or evicting browser storage can remove notes, so export backups regularly. Import validates the complete backup before writing, preserves imported IDs, and skips records whose IDs already exist.

Protected-note encryption protects the saved payload in this browser database, but does not encrypt browser backups, the device, or data while a note is unlocked in memory. Keep passwords and exported backups safe.

Reminders are checked while AppZ is open. Browser notifications require permission and cannot be guaranteed while the app or browser is closed. Recurrence uses the device's local time zone. Notes in Trash are permanently removed after seven days when the application is open.

Task/Notes integrations are local database operations, not a cross-database atomic transaction. AI assistance and location-based reminders are not implemented. OCR and audio transcription are intentionally omitted.

Rich-text formatting, nested checklists, checklist drag ordering, and collaboration are not implemented. History covers title, text, and checklist contents; it does not restore labels, colors, or reminders.
