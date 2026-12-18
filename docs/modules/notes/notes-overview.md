# Notes Module Overview

This document provides an overview of the Notes module, which is designed to allow users to create, organize, and manage personal notes.

## Purpose

Folders and notes use the [selected storage backend](../../core/persistence.md): unchanged guest IndexedDB or private QuillDB after Key Login. Rich-text/Markdown source and existing metadata retain their types.

The primary purpose of the Notes module is to provide a simple yet powerful tool for users to capture thoughts, ideas, and information. It supports rich text editing, organization into folders, and features like search, favorites, and trash for efficient note management.

## Features

*   **Note Creation & Editing:** New notes use a rich-text editor in both the creation dialog and full-page editor. Existing Markdown notes remain Markdown until explicitly converted; folder descriptions continue to use Markdown.
*   **Note Icons:** Choose an Iconify icon before the title in either editor. The saved icon replaces the default note icon in the folder navigation and appears beside the title in folder, dashboard, search, favorites, and pinned note lists, alongside any pin/favorite markers. It can be changed or removed later; notes without a selected icon keep their existing list appearance.
*   **Read Aloud:** Listen to a note or unsaved draft with on-device voice selection, speed control, play/pause/stop, and highlighting directly in the rich-text box. Legacy Markdown is highlighted in its in-place formatted preview. Inline controls do not cover the note, and playback continues when focus moves away or controls are hidden; requires browser speech/highlight support and an installed local voice.
*   **Folder Organization:** Organize notes into custom folders with deeper nesting. In the Notes side panel, folders appear alongside Dashboard. Expand a folder to reveal its notes and subfolders; select a folder to open it or a note to edit it. The list updates as folders and notes change.
*   **Move Folders:** Choose **Move** from a folder card menu or **Move Folder** in its folder view. Select another folder/subfolder or **Notes (top level)**. The whole subtree moves atomically on the selected storage backend; folder IDs, notes, and their metadata remain unchanged, and descendant levels are updated. The current location, deleted/unavailable destinations, and moves into the folder itself or its descendants are rejected. Cancel does not change data.
*   **Dashboard:** A central view to see recent notes, folders, and other relevant information.
*   **Search:** Full-text search functionality to quickly find notes.
*   **Favorites:** Mark important notes as favorites for easy access.
*   **Pinned Notes:** Pin notes in the editor and open the Pinned Notes view beside Favorites in the side menu.
*   **Trash:** Move deleted notes to a trash bin for potential recovery.
*   **Rich Text Editor:** A sticky, responsive toolbar supports formatting, headings, lists, links, alignment, undo/redo, text colors and tables. Tables support adding/removing rows and columns, headers, merging/splitting cells and resizing columns.
*   **Mermaid Diagrams:** Rich-text notes support editable Mermaid source and themed diagram previews. Paste a Mermaid block or use the editor toolbar; the copy control includes the source. See [Notes Editor Screen](./NotesEditorScreen.md) for limitations.

## Architecture

The Notes module follows the layered architecture defined for the application:

*   **Presentation Layer (`src/modules/notes/presentation`):** Contains React components (screens, hooks, components) responsible for the UI and user interaction.
    *   `screens/`: Contains various screens like `NotesDashboardScreen`, `NotesFolderViewScreen`, `NotesEditorScreen`, `NotesSearchScreen`, `NotesFavoritesScreen`, `NotesTrashScreen`.
    *   `components/`: Module-specific UI components (e.g., `NoteCard`, `FolderList`).
    *   `hooks/`: Custom hooks for interacting with module-specific logic.
*   **Domain Layer (`src/modules/notes/domain`):** Encapsulates the core business logic for notes and folders.
    *   `usecases/`: Contains use cases for managing notes (e.g., `CreateNoteUseCase`, `UpdateNoteUseCase`, `DeleteNoteUseCase`, `GetNotesByFolderUseCase`).
*   **Data Layer (`src/modules/notes/data`):** Handles data persistence for notes and folders.
    *   `datasources/`: Manages interaction with local storage or IndexedDB.
    *   `models/`: Defines data models for notes and folders.
    *   `repositories/`: Manages CRUD operations for notes and folders in IndexedDB.

## Data Handling

*   Notes and folder data are stored locally using IndexedDB via repositories.
*   The module likely uses a Zustand store or React Query to manage the real-time state of notes and folders for display and interaction.

## User Interactions

*   Users navigate through different screens to manage their notes.
*   The rich text editor allows for intuitive note creation and editing.
*   Drag-and-drop functionality might be used for organizing notes into folders.

## Dependencies

*   **Core:** Depends on `src/core/database` for IndexedDB access, `src/core/utils` for general utilities, `src/core/components` for reusable UI elements.
*   **External:** Uses [Tiptap](https://tiptap.dev/) for the rich text editor.
