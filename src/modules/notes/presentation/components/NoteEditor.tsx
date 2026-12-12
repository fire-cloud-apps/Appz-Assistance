import { useEffect, useRef, useState } from 'react'
import { Button, Group, SegmentedControl, Stack } from '@mantine/core'
import TurndownService from 'turndown'
import { MarkdownEditor } from '../../../../core/components/MarkdownEditor'
import { useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import Color from '@tiptap/extension-color'
import { TextStyle } from '@tiptap/extension-text-style'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { RichTextEditor } from '@mantine/tiptap'
import '@mantine/tiptap/styles.css'
import classes from './NoteEditor.module.css'

interface NoteEditorProps {
  content: string
  html?: string
  onChange: (content: string, html: string) => void
  placeholder?: string
}

export function NoteEditor({ content, html, onChange, placeholder = 'Start writing your note...' }: NoteEditorProps) {
  if (!html) {
    return <MarkdownEditor label="Note" value={content} onChange={value => onChange(value, '')} placeholder={placeholder} autosize minRows={12} />
  }

  return <RichNoteEditor content={html} onChange={onChange} placeholder={placeholder} />
}

function RichNoteEditor({ content, onChange, placeholder }: NoteEditorProps) {
  const isInternalUpdate = useRef(false)
  const [mode, setMode] = useState('edit')
  
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3, 4],
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
      Link.configure({
        openOnClick: false,
      }),
      Underline,
      Highlight,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Subscript,
      Superscript,
      Color,
      TextStyle,
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
    ],
    content,
    onUpdate: ({ editor }) => {
      onChange(editor.getText(), editor.getHTML())
    },
  })

  useEffect(() => {
    if (editor && !isInternalUpdate.current) {
      const currentHtml = editor.getHTML()
      if (content !== currentHtml && content !== editor.getText()) {
        editor.commands.setContent(content || '', { emitUpdate: false })
      }
    }
    isInternalUpdate.current = false
  }, [content, editor])

  useEffect(() => {
    editor?.setEditable(mode === 'edit', false)
  }, [editor, mode])

  if (!editor) {
    return null
  }

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <SegmentedControl
          aria-label="Note mode"
          value={mode}
          onChange={setMode}
          data={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]}
        />
        <Button size="xs" variant="subtle" onClick={() => {
          if (!window.confirm('Convert this rich-text note to Markdown? Colors, alignment, and other rich-text-only formatting will be removed.')) return
          const converter = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' })
          converter.addRule('taskItem', {
            filter: node => node.nodeName === 'LI' && node.getAttribute('data-type') === 'taskItem',
            replacement: (text, node) => `\n- [${node.getAttribute('data-checked') === 'true' ? 'x' : ' '}] ${text.trim()}\n`,
          })
          onChange(converter.turndown(editor.getHTML()), '')
        }}>Edit as Markdown</Button>
      </Group>
    <RichTextEditor editor={editor} className={classes.notesEditor}>
      {mode === 'edit' && (
      <RichTextEditor.Toolbar sticky stickyOffset="74px">
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Bold />
          <RichTextEditor.Italic />
          <RichTextEditor.Underline />
          <RichTextEditor.Strikethrough />
          <RichTextEditor.ClearFormatting />
          <RichTextEditor.Highlight />
          <RichTextEditor.Code />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.H1 />
          <RichTextEditor.H2 />
          <RichTextEditor.H3 />
          <RichTextEditor.H4 />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Blockquote />
          <RichTextEditor.Hr />
          <RichTextEditor.BulletList />
          <RichTextEditor.OrderedList />
          <RichTextEditor.Subscript />
          <RichTextEditor.Superscript />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Link />
          <RichTextEditor.Unlink />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.AlignLeft />
          <RichTextEditor.AlignCenter />
          <RichTextEditor.AlignJustify />
          <RichTextEditor.AlignRight />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Undo />
          <RichTextEditor.Redo />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.ColorPicker colors={['#252525', '#800000', '#008000', '#000080', '#4B0082', '#B9510D', '#808000', '#008080']} />
        </RichTextEditor.ControlsGroup>

        <RichTextEditor.ControlsGroup>
          <RichTextEditor.TaskList />
        </RichTextEditor.ControlsGroup>
      </RichTextEditor.Toolbar>
      )}

      <RichTextEditor.Content />
    </RichTextEditor>
    </Stack>
  )
}
