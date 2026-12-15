import { useId, useState } from 'react'
import { Input, SegmentedControl, Stack, Switch, Textarea, type TextareaProps } from '@mantine/core'
import { MarkdownPreview } from './MarkdownPreview'
import classes from './Markdown.module.css'

interface MarkdownEditorProps extends Omit<TextareaProps, 'value' | 'defaultValue' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  defaultMode?: 'edit' | 'preview'
  modeControl?: 'segmented' | 'switch'
}

export function MarkdownEditor({
  value, onChange, label, description = 'Supports Markdown: headings, lists, links, tables, and code.',
  error, required, withAsterisk, id, disabled, readOnly, defaultMode = 'edit', modeControl = 'segmented', ...props
}: MarkdownEditorProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [mode, setMode] = useState(defaultMode)
  const accessibleLabel = typeof label === 'string' ? label : 'Markdown content'

  return (
    <Input.Wrapper id={inputId} label={label} description={description} error={error} required={required} withAsterisk={withAsterisk}>
      <Stack gap="xs" mt={4}>
        {modeControl === 'switch' ? (
          <Switch
            label="Edit mode"
            aria-label={`${accessibleLabel} edit mode`}
            size="sm"
            checked={mode === 'edit'}
            onChange={event => setMode(event.currentTarget.checked ? 'edit' : 'preview')}
          />
        ) : <SegmentedControl
          aria-label={`${accessibleLabel} mode`}
          size="xs"
          value={mode}
          onChange={value => setMode(value === 'preview' ? 'preview' : 'edit')}
          data={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]}
        />}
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
