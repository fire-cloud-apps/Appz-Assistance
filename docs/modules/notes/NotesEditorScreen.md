# Notes Editor Screen

This document describes the `NotesEditorScreen`, which provides a rich interface for creating new notes and editing existing ones. It supports rich text formatting, tagging, and status management (pin, favorite).

## 1. Features

*   **Note Creation:** Allows users to create new notes. If initiated from a folder view, the note is pre-assigned to that folder.
*   **Note Editing:** Enables comprehensive editing of existing notes, including title, content, tags, and status.
*   **Rich Text Editor:** New notes use the rich-text editor in the creation dialog and full-page screen. On mobile the sticky formatting toolbar shows bold, italic, underline, strikethrough, blockquote, bullet list, and numbered list. Larger screens also provide headings, text color, highlighting, checklists, links, alignment, undo/redo, and table editing. Tables can be inserted or deleted; rows and columns added or removed; headers toggled; cells merged or split; and columns resized.
*   **Markdown Compatibility:** Existing notes without `contentHtml` retain their Markdown source and editor. "Edit as rich text" explicitly converts after confirmation. "Edit as Markdown" converts rich text after confirmation and may lose tables, colors, alignment, or other formatting. The Edit/Preview icon buttons never convert content. Folder descriptions remain Markdown.
*   **Markdown Preview:** The Markdown icon beside Preview renders the current draft as Markdown without converting or saving it. Typed Markdown syntax is interpreted alongside existing rich-text formatting, including headings, emphasis, lists, blockquotes, and GFM tables. Table rows entered on separate lines with Enter are supported. Rich-text tables also render, including paragraph content inside cells, tables without headers, and merged cells. HTML tables in Markdown-source notes are supported through sanitized HTML rendering; scripts, event handlers, and unsafe links are removed from the preview, not from the saved source. Edit returns to the unchanged draft; the original Preview still shows rich text. Colors and other rich-text-only styling are not shown in Markdown preview.
*   **Storage:** Rich text is saved in `contentHtml` and searchable plain text in `content`; both use the selected guest or QuillDB backend.
*   **Copy:** The copy icon copies the current note body, including unsaved edits, in Edit or Preview mode. Rich notes include HTML and plain text when supported; otherwise plain text is copied. Markdown notes copy their source. Clipboard permissions may be required.
*   **Download as Markdown:** The icon beside Copy downloads the current note body, including unsaved edits, in Edit or Preview mode as UTF-8 without an added BOM. The filename uses the note title (or `note.md` if blank). Existing Markdown is downloaded unchanged; rich text is converted to Markdown while preserving typed Markdown syntax and intentional backslashes, including tables, checklists, and Mermaid source. Table cell pipes are escaped once as required by GFM. Tables with merged cells are retained as HTML; colors and other rich-text-only formatting may be lost. Downloading does not change or save the note.
*   **Read Aloud:** The speaker icon beside Markdown download opens inline playback, voice, and speed controls without covering the note, including for unsaved drafts and Preview mode. Choose an on-device voice and reading speed, then play, pause/resume, or stop. Moving focus away or hiding the controls does not stop playback; reopen them to pause or stop. The spoken phrase and, when supported by the voice, the current word are highlighted directly in the existing rich-text box. Temporary browser highlights do not change formatting, selection, undo history, or saved content. Legacy Markdown uses a formatted preview while controls are open or playback is active, preserving the original Markdown for editing afterward. Code blocks and diagrams are skipped. Editing content, converting formats, or leaving the editor stops playback. Voice/speed changes stop playback so the next Play uses the new selection. Requires browser speech and CSS Custom Highlight API support and an installed system voice; remote voices are not used.
*   **Mermaid diagrams:** In rich-text notes, paste a complete `mermaid` fenced block or a recognized bare Mermaid diagram, or use the Insert Mermaid diagram toolbar control and paste or type the source there. Fences pasted into a Mermaid block are removed; existing fenced source is preserved and rendered. The editable source and rendered diagram appear together in Edit and Preview, follow the app's light/dark theme, and are saved with the note. Copy includes the source rather than an image. Invalid syntax leaves the source intact and shows an error. Previews are limited to 20,000 characters; image nodes, custom styles, and configuration directives are not supported. Paste a fenced block separately from surrounding prose for automatic detection.
*   **Legacy Markdown diagrams:** Markdown notes retain their source and do not render Mermaid diagrams until explicitly converted to rich text.
*   **Title Input:** A prominent text input field for the note's title.
*   **Note Icon:** The icon before the title opens the shared Iconify search picker. Choose or remove an icon in either editor; it also appears in the folder navigation. Searching sends only the search term to Iconify. The sanitized icon is stored with the note and displayed in the app's primary color without fetching it again.
*   **Tagging System:** Users can add multiple tags to a note using a `TagsInput` component, aiding in organization and search.
*   **Pin/Favorite Toggles:** Dedicated `Switch` components to mark a note as "pinned" (for quick access) or "favorite" (for important notes).
*   **Autosave Functionality:** Automatically saves changes to the note content and metadata after a short delay, preventing data loss.
*   **Draft Preservation:** Autosave tracks the snapshot actually written, queues newer edits for another save, and does not replace the local draft when query invalidation refreshes the saved record. New notes can be saved manually from either Edit or Preview mode.
*   **Manual Save Option:** A button to explicitly trigger a save operation at any time.
*   **Saving Status Indicator:** Displays real-time feedback on the saving status (e.g., "Saving...", "Typing...", "Saved X time ago", "New note", "No changes").
*   **Word Count:** Shows the total number of words in the note's content.
*   **Navigation:** A "Back" button to return to the previous screen (e.g., dashboard or folder view).
*   **Folder Context:** Displays the name of the folder the note belongs to, if applicable.
*   **Page Scrolling:** The editor uses normal application-page scrolling rather than a nested, fixed `100vh` scroll area, allowing the surrounding layout to adapt when the mobile keyboard changes the available height.

## 2. UI Components

The screen utilizes a combination of Mantine UI components for layout, input, and display, along with custom components for the rich text editor.

*   **Layout & Structure:** `Box`, `Stack`, `Group`, `Center` for organizing content.
*   **Information Display:** `Text` for status messages, word count, and folder name.
*   **Loading Indicator:** `Loader` for indicating data loading when fetching an existing note.
*   **Input Fields:**
    *   `TextInput`: For the note title.
    *   `TagsInput`: For managing note tags.
*   **Controls:**
    *   `Switch`: For "Pin" and "Favorite" toggles.
    *   `Button`: For "Back" navigation.
    *   `ActionIcon`: For manual save.
    *   `Tooltip`: Provides hover information for the manual save icon.
*   **Icons:** `Icon` from `@iconify/react` for visual cues (e.g., pin, star, floppy disk).
*   **Custom Components:**
    *   `NoteEditor`: The core rich text editor component, handling content input and formatting.

## 3. Data Handling

*   **URL Parameters:** `useParams` extracts the `id` (note ID) for editing existing notes. `useSearchParams` extracts `folderId` for new notes.
*   **Data Fetching Hooks:**
    *   `useNoteById(id)`: Fetches an existing note's data for editing.
    *   `useFolderById(folderId)`: Fetches folder details to display the folder name.
*   **Data Mutation Hooks:**
    *   `useUpdateNote()`: Handles the mutation for updating an existing note.
    *   `useCreateNote()`: Handles the mutation for creating a new note.
*   **Local State (`useState`):** Manages the current state of the note's `title`, `content`, `contentHtml`, `tags`, `isPinned`, `isFavorite`, and `initialLoadComplete`.
*   **Autosave Hook (`useDebouncedAutosave`):** A custom hook that debounces changes to the `noteData` and triggers the `saveNote` function automatically.
*   **`saveNote` Function:** An asynchronous callback that performs either a `createNote` or `updateNote` mutation based on whether the note is new or existing. It also handles navigation after creation.
*   **`NoteData` Interface:** Defines the structure of the data being managed and saved for a note.
*   **`dayjs`:** Used for formatting the "Saved X time ago" message.

## 4. User Interactions

*   **Title Input:** Users type directly into the `TextInput` to set the note's title.
*   **Content Editing:** Users interact with the `NoteEditor` to input and format the note's rich text content.
*   **Tag Management:** Users type tags into the `TagsInput` and press Enter to add them. They can also remove tags.
*   **Status Toggles:** Users click the `Switch` components to toggle the "Pin" and "Favorite" statuses.
*   **Navigation:** Clicking the "Back" button navigates to the previous screen.
*   **Manual Save:** Clicking the floppy disk `ActionIcon` explicitly saves the note.

## 5. Validations

*   **Empty Title Prevention:** Both the autosave and manual save mechanisms prevent saving if the note title is empty (after trimming whitespace).
*   **Manual Save Button State:** The manual save button is disabled if the title is empty, if a save operation is already in progress, or if there are no changes to save.
*   **Loading State:** A `Loader` is displayed when an existing note is being fetched, providing visual feedback.
*   **Initial Load Completion:** The `initialLoadComplete` state ensures that the autosave mechanism does not trigger prematurely before the existing note's data has been fully loaded into the component's state.

## 6. Enhancements / UX Improvements

*   **Version History:** Implement a version history feature to allow users to revert to previous versions of a note.
*   **Image/File Upload:** Integrate functionality to embed images or attach files to notes.
*   **Collaboration Features:** For multi-user environments, add real-time collaboration capabilities.
*   **Note Templates:** Allow users to create notes from predefined templates.
*   **Offline Support:** Enhance offline capabilities to ensure notes can be created and edited without an internet connection and synced later.
