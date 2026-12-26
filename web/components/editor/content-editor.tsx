"use client"

import { MarkdownEditor } from "@/components/editor/markdown-editor"
import { RichTextEditor } from "@/components/editor/rich-text-editor"

export type ContentEditorType = "html" | "markdown"

export function ContentEditor({
  contentType,
  value,
  placeholder,
  height,
  onChange,
  allowImages = true,
  topic = false,
}: {
  contentType: ContentEditorType
  value: string
  placeholder?: string
  height?: string
  onChange: (value: string) => void
  allowImages?: boolean
  topic?: boolean
}) {
  if (contentType === "markdown") {
    return (
      <MarkdownEditor
        value={value}
        placeholder={placeholder}
        height={height}
        onChange={onChange} allowImages={allowImages} topic={topic}
      />
    )
  }

  return (
    <RichTextEditor
      value={value}
      placeholder={placeholder}
      height={height}
      onChange={onChange} allowImages={allowImages} topic={topic}
    />
  )
}
