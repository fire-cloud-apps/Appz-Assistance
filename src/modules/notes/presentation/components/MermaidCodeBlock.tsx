import { Text } from '@mantine/core'
import CodeBlock from '@tiptap/extension-code-block'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { MermaidDiagram } from './MermaidDiagram'

function CodeBlockView({ node }: NodeViewProps) {
  const isMermaid = node.attrs.language === 'mermaid'
  return <NodeViewWrapper>
    {isMermaid && <Text size="xs" fw={600} contentEditable={false}>Mermaid source</Text>}
    <pre><NodeViewContent<'code'> as="code" /></pre>
    {isMermaid && <div contentEditable={false}><MermaidDiagram source={unwrapMermaidFence(node.textContent) ?? node.textContent} /></div>}
  </NodeViewWrapper>
}

export const MermaidCodeBlock = CodeBlock.extend({
  addNodeView() { return ReactNodeViewRenderer(CodeBlockView) },
})

export function unwrapMermaidFence(text: string): string | null {
  const fenced = /^```mermaid[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/i.exec(text.trim())
  return fenced ? fenced[1] : null
}

export function pastedMermaid(text: string): string | null {
  const trimmed = text.trim()
  const fenced = unwrapMermaidFence(trimmed)
  if (fenced !== null) return fenced
  if (/^(?:(?:graph|flowchart)\s+(?:TB|TD|BT|RL|LR)|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|quadrantChart|gitGraph|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey-beta|xychart-beta|block-beta|packet-beta|architecture-beta|kanban)\s*(?:\r?\n|$)/i.test(trimmed)) return trimmed
  return null
}
