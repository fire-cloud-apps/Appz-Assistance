# Sticky Notes

Sticky Notes is a capture and organization module, shown below Task Manager. Guests use its existing separate IndexedDB database; Key Login selects private QuillDB persistence through the [shared storage adapter](../../core/persistence.md). Notes, history, attachments, templates, and saved views switch together. Revision checks, encryption, quotas, and cleanup remain transactional. Remote editing requires a connection; drafts and floating-panel state remain device-local and workspace-scoped.

## Features

- Markdown notes open in Preview with a single Edit mode switch; turning it off returns to Preview. Switching modes preserves the source and does not create a history entry. Checklists support automatic saves, conflict detection, per-tab draft recovery, and text/checklist history. Checklist card previews show up to five vertically arranged items.
- Click anywhere on an active card (title, content, labels, or empty space) to open the popup, or focus its Open button and press Enter/Space. Selection, pinning, favorites, and the action menu remain independent; Trash cards must be restored before editing.
- An expand/restore icon beside the editor popup's close icon widens it to 70% of the viewport on larger screens, without shrinking it on small screens. Resizing preserves drafts and Markdown preview mode; reopening starts at the normal size.
- Pinning, favorites, color, labels, search, grid/list layouts, duplication, archive, Trash, bulk archive/Trash, and saved searches.
- A separate Filters card groups search, Color, sorting, layout, saved searches, label management, label shortcuts, and visible-note selection/bulk actions. Color options and the selected value show a swatch before the name; Default previews the active Theme Color.
- The Edited date and available favorite/menu actions stay aligned at the bottom of each card in grid and list layouts, including Archive and Trash.
- Cards have a subtle outline, rounded corners, and a 4 px left accent border in the note's selected Color; `default` uses the active Mantine Theme Color. Card backgrounds stay neutral in all note views, including light and dark themes.
- Daily, weekly, and monthly reminders, completion, snooze, and optional browser notifications.
- Iconify icon search and per-note icon selection. The selected, sanitized SVG is saved with the note, shown beside its title in list view, and used as a large, subtle card background (up to 160 px, constrained to fit inside the card). Icons use the Theme Color selected in Settings, including in the editor and floating panel, and update with the active Mantine theme without changing the saved note.
- New text and checklist notes start with `solar:pin-linear`, bundled locally so creation also works offline. You can replace or remove it; existing notes and explicit template icon choices are unchanged. Templates without an icon field use the default.
- Image attachments, a simple drawing canvas, and audio recording/playback. Attachments are limited to 10 MB each and 30 MB per note.
- Reusable user-created templates, sticky-to-sticky links with backlinks, and conversion to a Task Manager task or promotion to the existing Notes module.
- Promoting a text note to Notes preserves its Markdown source and adds a source link. Checklist promotion retains its existing rich-text checklist representation.
- A dashboard summary and a floating note panel.
- Optional password protection using PBKDF2-derived AES-GCM encryption. Protected note content, history, icon, links, and attachments are encrypted together. Passwords are not stored and cannot be recovered; protected notes do not use plaintext session draft recovery.
- Versioned JSON backup and import, including attachments and protected notes.

Iconify search sends only the search term to Iconify. Selected SVG markup is sanitized before storage and rendering. Icons already saved on notes work offline; searching and selecting new icons requires a network connection.

The bundled [solar:pin-linear icon](https://icon-sets.iconify.design/solar/pin-linear/) is from Solar by [480 Design](https://www.figma.com/community/file/1166831539721848736), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its SVG geometry is included unchanged and rendered in the active theme color.

## Data, privacy, and limitations

Notes and settings remain in this browser; there is no Sticky Notes backend sync or cross-device collaboration. Clearing or evicting browser storage can remove notes, so export backups regularly. Import validates the complete backup before writing, preserves imported IDs, and skips records whose IDs already exist.

Protected-note encryption protects the saved payload in this browser database, but does not encrypt browser backups, the device, or data while a note is unlocked in memory. Keep passwords and exported backups safe.

Reminders are checked while AppZ is open. Browser notifications require permission and cannot be guaranteed while the app or browser is closed. Recurrence uses the device's local time zone. Notes in Trash are permanently removed after seven days when the application is open.

Task/Notes integrations are local database operations, not a cross-database atomic transaction. AI assistance and location-based reminders are not implemented. OCR and audio transcription are intentionally omitted.

Rich-text formatting, nested checklists, checklist drag ordering, and collaboration are not implemented. History covers title, text, and checklist contents; it does not restore labels, colors, or reminders.
