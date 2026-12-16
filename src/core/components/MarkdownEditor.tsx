import { useId, useState } from 'react'
import { Input, Stack, Textarea, type TextareaProps } from '@mantine/core'
import { MarkdownPreview } from './MarkdownPreview'
import { EditorModeButtons } from './EditorModeButtons'
import classes from './Markdown.module.css'

interface MarkdownEditorProps extends Omit<TextareaProps, 'value' | 'defaultValue' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  defaultMode?: 'edit' | 'preview'
}

export function MarkdownEditor({
  value, onChange, label, description = 'Supports Markdown: headings, lists, links, tables, and code.',
  error, required, withAsterisk, id, disabled, readOnly, defaultMode = 'edit', ...props
}: MarkdownEditorProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [mode, setMode] = useState(defaultMode)
  const accessibleLabel = typeof label === 'string' ? label : 'Markdown content'

  return (
    <Input.Wrapper id={inputId} label={label} description={description} error={error} required={required} withAsterisk={withAsterisk}>
      <Stack gap="xs" mt={4}>
        <EditorModeButtons label={accessibleLabel} mode={mode} onChange={setMode} />
        {mode === 'edit' ? (
          <Textarea
            {...props}
            id={inputId}
            aria-label={props['aria-label'] ?? accessibleLabel}
            disabled={disabled}
            readOnly={readOnly}
            required={required}
            value={value}
            onChange={event => onChange(event.currentTarget.value)}
            classNames={{ input: classes.source }}
          />
        ) : (
          <MarkdownPreview value={value} className={classes.editorPreview} role="region" aria-label={`${accessibleLabel} preview`} />
        )}
      </Stack>
    </Input.Wrapper>
  )
}
