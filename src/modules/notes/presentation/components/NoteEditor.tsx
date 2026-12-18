import { useEffect, useRef, useState } from 'react'
import { ActionIcon, Box, Group, Stack, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Icon } from '@iconify/react'
import copyIcon from '@iconify-icons/tabler/copy'
import downloadIcon from '@iconify-icons/tabler/download'
import markdownIcon from '@iconify-icons/tabler/markdown'
import richTextIcon from '@iconify-icons/tabler/typography'
import diagramIcon from '@iconify-icons/tabler/chart-dots-3'
import tablePlus from '@iconify-icons/tabler/table-plus'
import tableOff from '@iconify-icons/tabler/table-off'
import columnInsertLeft from '@iconify-icons/tabler/column-insert-left'
import columnInsertRight from '@iconify-icons/tabler/column-insert-right'
import columnRemove from '@iconify-icons/tabler/column-remove'
import rowInsertTop from '@iconify-icons/tabler/row-insert-top'
import rowInsertBottom from '@iconify-icons/tabler/row-insert-bottom'
import rowRemove from '@iconify-icons/tabler/row-remove'
import tableRow from '@iconify-icons/tabler/table-row'
import tableColumn from '@iconify-icons/tabler/table-column'
import tableOptions from '@iconify-icons/tabler/table-options'
import arrowsJoin from '@iconify-icons/tabler/arrows-join'
import arrowsSplit from '@iconify-icons/tabler/arrows-split'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'
import { MarkdownEditor } from '../../../../core/components/MarkdownEditor'
import { MarkdownPreview } from '../../../../core/components/MarkdownPreview'
import { EditorModeButtons, type EditorMode } from '../../../../core/components/EditorModeButtons'
import { useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import Color from '@tiptap/extension-color'
import { TextStyle } from '@tiptap/extension-text-style'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { RichTextEditor } from '@mantine/tiptap'
import '@mantine/tiptap/styles.css'
import classes from './NoteEditor.module.css'
import { MermaidCodeBlock, pastedMermaid, unwrapMermaidFence } from './MermaidCodeBlock'
import { NoteReadAloud } from './NoteReadAloud'
import { escapeTablePipes } from '../../domain/markdownTable'

interface NoteEditorProps {
  content: string
  html?: string
  onChange: (content: string, html: string) => void
  placeholder?: string
  stickyOffset?: string
  label?: string
  title?: string
}

function toMarkdown(html: string, preserveMarkdown = false): string {
  const converter = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' })
  if (preserveMarkdown) converter.escape = text => text
  converter.use(gfm)
  const document = new DOMParser().parseFromString(html, 'text/html')
  if (preserveMarkdown) {
    const fencedParagraphs = new WeakSet<Element>()
    for (const paragraph of document.querySelectorAll('p')) {
      const opening = /^ {0,3}(`{3,}|~{3,})[^\n]*$/.exec(paragraph.textContent ?? '')
      if (!opening || fencedParagraphs.has(paragraph) || paragraph.closest('table')) continue
      const fence = opening[1]
      const paragraphs: Element[] = [paragraph]
      let next = paragraph.nextElementSibling
      while (next?.tagName === 'P') {
        paragraphs.push(next)
        const closing = /^ {0,3}(`+|~+)\s*$/.exec(next.textContent ?? '')
        if (closing && closing[1][0] === fence[0] && closing[1].length >= fence.length) {
          paragraphs.forEach(item => fencedParagraphs.add(item))
          break
        }
        next = next.nextElementSibling
      }
    }
    converter.addRule('markdownFenceParagraph', {
      filter: node => fencedParagraphs.has(node),
      replacement: text => `\n${text.replace(/^\n+|\n+$/g, '')}\n`,
    })
  }
  converter.addRule('tableCell', {
    filter: node => (node.nodeName === 'TH' || node.nodeName === 'TD') && !!node.closest('table'),
    replacement: (text, node) => {
      const cell = preserveMarkdown ? text.trim().replace(/\n+/g, '<br>') : text
      return `${node.previousElementSibling ? ' ' : '| '}${escapeTablePipes(cell)} |`
    },
  })
  if (preserveMarkdown) {
    converter.addRule('markdownTableParagraph', {
      filter: node => {
        const isRow = (element: Element | null): element is HTMLElement =>
          !!element && element.nodeName === 'P' && !element.closest('table') && (element.textContent ?? '').includes('|')
        const isDelimiter = (element: Element | null) => isRow(element) &&
          /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(element.textContent ?? '')
        if (!isRow(node)) return false
        if (isDelimiter(node.nextElementSibling)) return true
        let row: Element | null = node
        while (isRow(row)) {
          if (isDelimiter(row) && isRow(row.previousElementSibling)) return true
          row = row.previousElementSibling
        }
        return false
      },
      replacement: text => `\n${text.trim()}\n`,
    })
  }
  converter.addRule('taskItem', {
    filter: node => node.nodeName === 'LI' && node.getAttribute('data-type') === 'taskItem',
    replacement: (text, node) => `\n- [${node.getAttribute('data-checked') === 'true' ? 'x' : ' '}] ${text.trim()}\n`,
  })
  converter.addRule('tableWithSpans', {
    filter: node => node.nodeName === 'TABLE' && !!node.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])'),
    replacement: (_, node) => `\n\n${node.outerHTML}\n\n`,
  })
  converter.addRule('mermaidBlock', {
    filter: node => node.nodeName === 'PRE' && !!node.querySelector('code.language-mermaid'),
    replacement: (_, node) => {
      const source = node.textContent ?? ''
      return `\n\n\`\`\`mermaid\n${unwrapMermaidFence(source) ?? source}\n\`\`\`\n\n`
    },
  })
  document.querySelectorAll('table colgroup').forEach(group => group.remove())
  return converter.turndown(document.body)
}

function DownloadNoteButton({ getMarkdown, title, disabled }: { getMarkdown: () => string; title?: string; disabled: boolean }) {
  const download = () => {
    let url: string | undefined
    try {
      const name = (title ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 120).replace(/[. ]+$/, '')
      const filename = !name ? 'note' : /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? `_${name}` : name
      url = URL.createObjectURL(new Blob([getMarkdown()], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `${filename}.md`
      document.body.appendChild(link)
      try { link.click() } finally { link.remove() }
      const objectUrl = url
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (reason) {
      if (url) URL.revokeObjectURL(url)
      notifications.show({ color: 'red', title: 'Could not download note', message: reason instanceof Error ? reason.message : 'Please try again.' })
    }
  }
  return <Tooltip label="Download as Markdown">
    <ActionIcon type="button" aria-label="Download as Markdown" variant="subtle" disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={download}>
      <Icon icon={downloadIcon} width={18} />
    </ActionIcon>
  </Tooltip>
}

function CopyNoteButton({ getDraft, disabled }: { getDraft: () => { text: string; html?: string }; disabled: boolean }) {
  const [copying, setCopying] = useState(false)
  const copy = async () => {
    setCopying(true)
    try {
      const { text, html } = getDraft()
      if (!navigator.clipboard) throw new Error('Clipboard access is unavailable. Use a secure connection and check browser permissions.')
      const rich = !!html && typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard.write === 'function'
        && (typeof ClipboardItem.supports !== 'function' || ClipboardItem.supports('text/html'))
      if (rich) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        })])
      } else {
        await navigator.clipboard.writeText(text)
      }
      notifications.show({ color: 'green', message: html && !rich ? 'Note copied as plain text.' : 'Note copied to clipboard.' })
    } catch (reason) {
      notifications.show({ color: 'red', title: 'Could not copy note', message: reason instanceof Error ? reason.message : 'Check clipboard permissions and try again.' })
    } finally {
      setCopying(false)
    }
  }
  return <Tooltip label="Copy note content">
    <ActionIcon type="button" aria-label="Copy note content" variant="subtle" disabled={disabled} loading={copying}
      onMouseDown={event => event.preventDefault()} onClick={() => void copy()}>
      <Icon icon={copyIcon} width={18} />
    </ActionIcon>
  </Tooltip>
}

export function NoteEditor({ content, html, onChange, placeholder = 'Start writing your note...', stickyOffset = '74px', label = 'Note', title }: NoteEditorProps) {
  const [format, setFormat] = useState<'markdown' | 'rich'>(() => !html && content ? 'markdown' : 'rich')
  const markdownRoot = useRef<HTMLDivElement | null>(null)

  if (format === 'markdown') {
    return <NoteReadAloud content={content} disabled={!content.trim()} getRoot={() => markdownRoot.current}>
    {({ button, popup, reading }) => <Stack gap="xs" className={classes.readingSurface}>
      <Group justify="space-between">
      <Tooltip label="Edit as rich text"><ActionIcon type="button" aria-label="Edit as rich text" variant="subtle" onClick={() => {
        if (!window.confirm('Convert this Markdown note to rich text? Some unsupported Markdown formatting may change.')) return
        const converted = renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>)
        onChange(content, converted)
        setFormat('rich')
      }}><Icon icon={richTextIcon} width={18} /></ActionIcon></Tooltip>
      <Group gap="xs">
      <CopyNoteButton disabled={!content} getDraft={() => ({ text: content })} />
      <DownloadNoteButton disabled={!content} title={title} getMarkdown={() => content} />
      {button}
      </Group>
      </Group>
      {popup}
      {reading ? <Box ref={markdownRoot}>
        <MarkdownPreview value={content} allowHtml role="region" aria-label={`${label} reading preview`} />
      </Box> : <MarkdownEditor label={label} value={content} onChange={value => onChange(value, '')} placeholder={placeholder} autosize minRows={8} withMarkdownPreview allowHtml />}
    </Stack>}
    </NoteReadAloud>
  }

  return <RichNoteEditor content={html ?? ''} label={label} title={title} onChange={onChange} placeholder={placeholder}
    stickyOffset={stickyOffset} onMarkdown={() => setFormat('markdown')} />
}

function RichNoteEditor({ content, onChange, placeholder, stickyOffset, label, title, onMarkdown }: NoteEditorProps & { onMarkdown: () => void }) {
  const [mode, setMode] = useState<EditorMode>('edit')
  const [markdownPreview, setMarkdownPreview] = useState(false)
  const previewRoot = useRef<HTMLDivElement | null>(null)
  const previewMarkdown = markdownPreview ? toMarkdown(content, true) : ''
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false }, codeBlock: false }),
      Placeholder.configure({ placeholder }),
      Highlight,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Subscript,
      Superscript,
      TextStyle,
      Color,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      MermaidCodeBlock,
    ],
    content,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': label ?? 'Note', 'aria-multiline': 'true' },
      handlePaste(view, event) {
        const parent = view.state.selection.$from.parent
        if (parent.type.name === 'codeBlock') {
          if (parent.attrs.language !== 'mermaid') return false
          const source = unwrapMermaidFence(event.clipboardData?.getData('text/plain') ?? '')
          if (source === null) return false
          view.dispatch(view.state.tr.insertText(source).scrollIntoView())
          return true
        }
        const source = pastedMermaid(event.clipboardData?.getData('text/plain') ?? '')
        if (!source) return false
        const node = view.state.schema.nodes.codeBlock.create({ language: 'mermaid' }, view.state.schema.text(source))
        view.dispatch(view.state.tr.replaceSelectionWith(node).scrollIntoView())
        return true
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getText({ blockSeparator: '\n' }), editor.getHTML()),
  })

  useEffect(() => {
    if (editor && content !== editor.getHTML() && !(content === '' && editor.isEmpty)) {
      editor.commands.setContent(content || '', { emitUpdate: false })
    }
  }, [content, editor])

  useEffect(() => { editor?.setEditable(mode === 'edit' && !markdownPreview, false) }, [editor, mode, markdownPreview])

  if (!editor) return null

  const tableControls = [
    { label: 'Insert table', icon: tablePlus, run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), enabled: editor.can().insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
    { label: 'Delete table', icon: tableOff, run: () => editor.chain().focus().deleteTable().run(), enabled: editor.can().deleteTable() },
    { label: 'Add column before', icon: columnInsertLeft, run: () => editor.chain().focus().addColumnBefore().run(), enabled: editor.can().addColumnBefore() },
    { label: 'Add column after', icon: columnInsertRight, run: () => editor.chain().focus().addColumnAfter().run(), enabled: editor.can().addColumnAfter() },
    { label: 'Delete column', icon: columnRemove, run: () => editor.chain().focus().deleteColumn().run(), enabled: editor.can().deleteColumn() },
    { label: 'Add row before', icon: rowInsertTop, run: () => editor.chain().focus().addRowBefore().run(), enabled: editor.can().addRowBefore() },
    { label: 'Add row after', icon: rowInsertBottom, run: () => editor.chain().focus().addRowAfter().run(), enabled: editor.can().addRowAfter() },
    { label: 'Delete row', icon: rowRemove, run: () => editor.chain().focus().deleteRow().run(), enabled: editor.can().deleteRow() },
    { label: 'Toggle header row', icon: tableRow, run: () => editor.chain().focus().toggleHeaderRow().run(), enabled: editor.can().toggleHeaderRow() },
    { label: 'Toggle header column', icon: tableColumn, run: () => editor.chain().focus().toggleHeaderColumn().run(), enabled: editor.can().toggleHeaderColumn() },
    { label: 'Toggle header cell', icon: tableOptions, run: () => editor.chain().focus().toggleHeaderCell().run(), enabled: editor.can().toggleHeaderCell() },
    { label: 'Merge cells', icon: arrowsJoin, run: () => editor.chain().focus().mergeCells().run(), enabled: editor.can().mergeCells() },
    { label: 'Split cell', icon: arrowsSplit, run: () => editor.chain().focus().splitCell().run(), enabled: editor.can().splitCell() },
  ]

  return <NoteReadAloud content={markdownPreview ? previewMarkdown : content} disabled={editor.isEmpty}
    getRoot={() => markdownPreview ? previewRoot.current : editor.view.dom}>
  {({ button, popup }) => <Stack gap="xs" className={classes.readingSurface}>
    <Group justify="space-between">
      <EditorModeButtons label={label ?? 'Note'} mode={mode}
        onChange={value => { setMarkdownPreview(false); setMode(value) }}
        onMarkdownPreview={() => setMarkdownPreview(true)} markdownPreviewActive={markdownPreview} />
      <Group gap="xs">
      <CopyNoteButton disabled={editor.isEmpty} getDraft={() => ({
        text: editor.getText({ blockSeparator: '\n' }), html: editor.getHTML(),
      })} />
      <DownloadNoteButton disabled={editor.isEmpty} title={title} getMarkdown={() => toMarkdown(editor.getHTML(), true)} />
      {button}
      <Tooltip label="Edit as Markdown"><ActionIcon type="button" aria-label="Edit as Markdown" variant="subtle"
        onMouseDown={event => event.preventDefault()} onClick={() => {
        if (!window.confirm('Convert this rich-text note to Markdown? Tables, colors, alignment, and other rich-text-only formatting may be lost.')) return
        onChange(toMarkdown(editor.getHTML()), '')
        onMarkdown()
      }}><Icon icon={markdownIcon} width={18} /></ActionIcon></Tooltip>
      </Group>
    </Group>
    {popup}
    {markdownPreview && <Box ref={previewRoot}>
      <MarkdownPreview value={previewMarkdown} allowHtml role="region" aria-label={`${label ?? 'Note'} Markdown preview`} />
    </Box>}
    <RichTextEditor editor={editor} className={classes.notesEditor} hidden={markdownPreview}>
      {mode === 'edit' && !markdownPreview && <RichTextEditor.Toolbar sticky stickyOffset={stickyOffset}>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Bold /><RichTextEditor.Italic /><RichTextEditor.Underline /><RichTextEditor.Strikethrough />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}>
          <RichTextEditor.ClearFormatting /><RichTextEditor.Highlight /><RichTextEditor.Code />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}><RichTextEditor.H1 /><RichTextEditor.H2 /><RichTextEditor.H3 /><RichTextEditor.H4 /></RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Blockquote /><RichTextEditor.BulletList /><RichTextEditor.OrderedList />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}>
          <RichTextEditor.Hr /><RichTextEditor.TaskList /><RichTextEditor.Subscript /><RichTextEditor.Superscript />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}>
          <RichTextEditor.Control aria-label="Insert Mermaid diagram" title="Insert Mermaid diagram"
            onMouseDown={event => event.preventDefault()} onClick={() => editor.chain().focus().setCodeBlock({ language: 'mermaid' }).run()}>
            <Icon icon={diagramIcon} width={16} />
          </RichTextEditor.Control>
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}><RichTextEditor.Link /><RichTextEditor.Unlink /></RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}><RichTextEditor.AlignLeft /><RichTextEditor.AlignCenter /><RichTextEditor.AlignJustify /><RichTextEditor.AlignRight /></RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}><RichTextEditor.Undo /><RichTextEditor.Redo /></RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup className={classes.desktopControl}>
          <RichTextEditor.ColorPicker colors={['#252525', '#e03131', '#7048e8', '#1098ad', '#2f9e44', '#f08c00']} />
          {['#e03131', '#7048e8', '#1098ad', '#2f9e44', '#f08c00'].map(color => <RichTextEditor.Color key={color} color={color} />)}
          <RichTextEditor.UnsetColor />
        </RichTextEditor.ControlsGroup>
        {[tableControls.slice(0, 2), tableControls.slice(2, 5), tableControls.slice(5, 8), tableControls.slice(8)].map((group, index) =>
          <RichTextEditor.ControlsGroup key={index} className={classes.desktopControl}>
            {group.map(control => <RichTextEditor.Control key={control.label} aria-label={control.label} title={control.label}
              disabled={!control.enabled} onMouseDown={event => event.preventDefault()} onClick={control.run}>
              <Icon icon={control.icon} width={16} />
            </RichTextEditor.Control>)}
          </RichTextEditor.ControlsGroup>)}
      </RichTextEditor.Toolbar>}
      <RichTextEditor.Content />
    </RichTextEditor>
  </Stack>}
  </NoteReadAloud>
}
