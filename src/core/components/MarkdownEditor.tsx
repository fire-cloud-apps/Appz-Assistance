import { useId, useState } from 'react'
import { Input, SegmentedControl, Stack, Textarea, type TextareaProps } from '@mantine/core'
import { MarkdownPreview } from './MarkdownPreview'
import classes from './Markdown.module.css'

interface MarkdownEditorProps extends Omit<TextareaProps, 'value' | 'defaultValue' | 'onChange'> {
  value: string
  onChange: (value: string) => void
}

export function MarkdownEditor({
  value, onChange, label, description = 'Supports Markdown: headings, lists, links, tables, and code.',
  error, required, withAsterisk, id, disabled, readOnly, ...props
}: MarkdownEditorProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [mode, setMode] = useState('edit')
  const accessibleLabel = typeof label === 'string' ? label : 'Markdown content'

  return (
    <Input.Wrapper id={inputId} label={label} description={description} error={error} required={required} withAsterisk={withAsterisk}>
      <Stack gap="xs" mt={4}>
        <SegmentedControl
          aria-label={`${accessibleLabel} mode`}
          size="xs"
          value={mode}
          onChange={setMode}
          data={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]}
        />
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
