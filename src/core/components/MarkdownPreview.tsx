import { Anchor, Box, Text, type BoxProps, type ElementProps } from '@mantine/core'
import ReactMarkdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import classes from './Markdown.module.css'

interface MarkdownPreviewProps extends BoxProps, ElementProps<'div', keyof BoxProps> {
  value: string
  emptyText?: string
  allowHtml?: boolean
}

export function MarkdownPreview({ value, emptyText = 'Nothing to preview yet.', allowHtml = false, className, ...props }: MarkdownPreviewProps) {
  return (
    <Box {...props} className={[classes.preview, className].filter(Boolean).join(' ')}>
      {value.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={allowHtml ? [rehypeRaw, rehypeSanitize] : []}
          components={{
            a: ({ href, children }) => <Anchor href={href} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>{children}</Anchor>,
            img: ({ src, alt }) => <Anchor href={src} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>{alt || 'View image'}</Anchor>,
          }}
        >{value}</ReactMarkdown>
      ) : <Text size="sm" c="dimmed">{emptyText}</Text>}
    </Box>
  )
}

export function MarkdownText({ value }: { value: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      allowedElements={['img']}
      unwrapDisallowed
      components={{ img: ({ alt }) => <>{alt}</> }}
    >{value}</ReactMarkdown>
  )
}
