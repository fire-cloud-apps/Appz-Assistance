import { Alert, Box, Stack, SimpleGrid, Loader, Center, Text, Button, Group, Breadcrumbs, Anchor } from '@mantine/core'
import { Icon } from '@iconify/react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useFolderById, useSubFolders, useNotesByFolder, useDeleteFolder, useDeleteNote, useAllFolders } from '../hooks/useNoteQueries'
import { FolderCard } from '../components/FolderCard'
import { NoteListItem } from '../components/NoteListItem'
import { CreateFolderModal, CreateNoteModal, DeleteConfirmationModal, MoveFolderModal } from '../components'
import { useNoteStore } from '../hooks/useNoteStore'
import { useState } from 'react'
import { MarkdownPreview } from '../../../../core/components/MarkdownPreview'
import { getFolderPath } from '../../domain/folderHierarchy'
import type { Folder } from '../../data/models/Folder'

export function NotesFolderViewScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  
  const { data: folder, isLoading: folderLoading } = useFolderById(id || '')
  const { data: subFolders = [], isLoading: subFoldersLoading } = useSubFolders(id || '')
  const { data: notes = [], isLoading: notesLoading } = useNotesByFolder(id || '')
  const { data: folders = [], isLoading: foldersLoading, isError: foldersError, refetch: refetchFolders } = useAllFolders()
  const deleteFolder = useDeleteFolder()
  const deleteNote = useDeleteNote()
  const [movingFolderId, setMovingFolderId] = useState<string | null>(null)

  const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null)
  const [deleteNoteTitle, setDeleteNoteTitle] = useState<string | null>(null)
  const [isDeleteNoteModalOpen, setIsDeleteNoteModalOpen] = useState(false)
  
  const {
    isCreateFolderModalOpen,
    isEditFolderModalOpen,
    editingFolderId,
    isCreateNoteModalOpen,
    isDeleteFolderModalOpen,
    openCreateFolderModal,
    closeCreateFolderModal,
    openEditFolderModal,
    closeEditFolderModal,
    openCreateNoteModal,
    closeCreateNoteModal,
    deleteFolderId,
    deleteFolderName,
    openDeleteFolderModal,
    closeDeleteFolderModal,
  } = useNoteStore()

  const isLoading = folderLoading || subFoldersLoading || notesLoading || foldersLoading

  const handleFolderSelect = (folderId: string) => {
    navigate(`/notes/folder/${folderId}`)
  }

  const handleNoteSelect = (noteId: string) => {
    navigate(`/notes/editor/${noteId}`)
  }

  const handleNoteEdit = (noteId: string) => {
    navigate(`/notes/editor/${noteId}`)
  }

  const handleNoteDelete = (noteId: string, noteTitle: string) => {
    setDeleteNoteId(noteId)
    setDeleteNoteTitle(noteTitle)
    setIsDeleteNoteModalOpen(true)
  }

  const confirmDeleteNote = () => {
    if (deleteNoteId) {
      deleteNote.mutate(deleteNoteId, {
        onSuccess: () => {
          setIsDeleteNoteModalOpen(false)
          setDeleteNoteId(null)
          setDeleteNoteTitle(null)
        }
      })
    }
  }

  const handleDeleteFolder = () => {
    if (deleteFolderId) {
      deleteFolder.mutate(deleteFolderId, {
        onSuccess: () => {
          closeDeleteFolderModal()
          navigate('/notes')
        }
      })
    }
  }

  if (isLoading) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )
  }

  if (!folder) {
    return (
      <Center h="100vh">
        <Stack align="center" gap="md">
          <Text size="xl">Folder not found</Text>
          <Button onClick={() => navigate('/notes')}>Go to Dashboard</Button>
        </Stack>
      </Center>
    )
  }

  let ancestors: Folder[] = []
  let hierarchyError: string | null = null
  try {
    ancestors = getFolderPath(folders, folder.parentId)
  } catch (reason) {
    hierarchyError = reason instanceof Error ? reason.message : 'Could not load the folder hierarchy.'
  }

  return (
    <Box style={{ position: 'relative', minHeight: '100%' }}>
      <Stack gap="md" pt="sm">
        <Group>
          <Button
            variant="subtle"
            leftSection={<Icon icon="tabler:arrow-left" width={16} />}
            onClick={() => navigate(folder.parentId ? `/notes/folder/${folder.parentId}` : '/notes')}
          >
            Back
          </Button>
        </Group>

        {foldersError ? <Alert color="red" role="alert">Could not load the folder hierarchy.
          <Button size="compact-xs" variant="subtle" onClick={() => void refetchFolders()}>Retry</Button>
        </Alert> : hierarchyError ? <Alert color="red" role="alert">{hierarchyError}</Alert> : <Breadcrumbs style={{ flexWrap: 'wrap' }}>
          <Anchor component={Link} to="/notes">Notes</Anchor>
          {ancestors.map(parentFolder => (
            <Anchor key={parentFolder.id} component={Link} to={`/notes/folder/${parentFolder.id}`}>
              {parentFolder.name}
            </Anchor>
          ))}
          <Text>{folder.name}</Text>
        </Breadcrumbs>}

        <Group justify="space-between" align="center">
          <Text size="xl" fw={700}>{folder.name}</Text>
          <Group>
            <Button
              variant="light"
              leftSection={<Icon icon="tabler:edit" width={16} />}
              onClick={() => openEditFolderModal(folder.id)}
            >
              Edit Folder
            </Button>
            <Button variant="light" onClick={() => setMovingFolderId(folder.id)}>Move Folder</Button>
            <Button
              variant="light"
              leftSection={<Icon icon="tabler:plus" width={16} />}
              onClick={() => openCreateNoteModal()}
            >
              New Note
            </Button>
            <Button
              variant="light"
              leftSection={<Icon icon="tabler:plus" width={16} />}
              onClick={() => openCreateFolderModal()}
            >
              New Subfolder
            </Button>
          </Group>
        </Group>

        {folder.description && (
          <MarkdownPreview value={folder.description} c="dimmed" />
        )}

        {subFolders.length > 0 && (
          <>
            <Text size="lg" fw={600} mt="md">Subfolders</Text>
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
              {subFolders.map(subFolder => (
                <FolderCard
                  key={subFolder.id}
                  folder={subFolder}
                  onSelect={() => handleFolderSelect(subFolder.id)}
                  onEdit={() => openEditFolderModal(subFolder.id)}
                  onDelete={() => openDeleteFolderModal(subFolder.id, subFolder.name)}
                  onAddNote={() => navigate(`/notes/create?folderId=${subFolder.id}`)}
                  onAddSubfolder={() => handleFolderSelect(subFolder.id)}
                  onMove={() => setMovingFolderId(subFolder.id)}
                />
              ))}
            </SimpleGrid>
          </>
        )}

        <Text size="lg" fw={600} mt="md">Notes ({notes.length})</Text>
        {notes.length === 0 ? (
          <Box p="xl" style={{ textAlign: 'center', background: 'var(--mantine-color-gray-0)', borderRadius: 'var(--mantine-radius-md)' }}>
            <Text c="dimmed">No notes in this folder</Text>
            <Button 
              variant="light" 
              mt="md"
              onClick={() => openCreateNoteModal()}
            >
              Create your first note
            </Button>
          </Box>
        ) : (
          <Stack gap="sm">
            {notes.map(note => (
              <NoteListItem
                key={note.id}
                note={note}
                onClick={() => handleNoteSelect(note.id)}
                onEdit={() => handleNoteEdit(note.id)}
                onDelete={() => handleNoteDelete(note.id, note.title)}
              />
            ))}
          </Stack>
        )}
      </Stack>

      {movingFolderId && <MoveFolderModal folderId={movingFolderId} onClose={() => setMovingFolderId(null)} />}
      <CreateFolderModal
        opened={isCreateFolderModalOpen}
        onClose={closeCreateFolderModal}
        parentId={id || null}
        level={(folder?.level || 0) + 1}
      />

      <CreateFolderModal
        opened={isEditFolderModalOpen}
        onClose={closeEditFolderModal}
        folderId={editingFolderId}
      />

      <CreateNoteModal
        opened={isCreateNoteModalOpen}
        onClose={closeCreateNoteModal}
        folderId={id || ''}
      />

      <DeleteConfirmationModal
        opened={isDeleteFolderModalOpen}
        onClose={closeDeleteFolderModal}
        onConfirm={handleDeleteFolder}
        title="Delete Folder"
        description={`Are you sure you want to delete "${deleteFolderName}"? All notes in this folder will also be moved to trash.`}
      />

      <DeleteConfirmationModal
        opened={isDeleteNoteModalOpen}
        onClose={() => setIsDeleteNoteModalOpen(false)}
        onConfirm={confirmDeleteNote}
        title="Delete Note"
        description={`Are you sure you want to delete "${deleteNoteTitle}"?`}
      />
    </Box>
  )
}
