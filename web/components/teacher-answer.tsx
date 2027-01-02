// Render a small text-only Markdown subset. No remote images or raw HTML.
function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((s, i) => {
    if (i % 2 === 0) return s
    return s.startsWith("**") ? (
      <strong key={i}>{s.slice(2, -2)}</strong>
    ) : (
      <code className="rounded bg-muted px-1 text-sm" key={i}>
        {s.slice(1, -1)}
      </code>
    )
  })
}
export function TeacherAnswer({ text }: { text: string }) {
  return (
    <div className="leading-[1.9] whitespace-pre-wrap">
      {text.split("\n").map((line, i) => {
        const heading = /^#{1,4}\s+(.+)/.exec(line)
        if (heading)
          return (
            <h3 key={i} className="mt-3 mb-1 text-base font-semibold">
              {inline(heading[1])}
            </h3>
          )
        if (/^[-*] /.test(line))
          return (
            <div key={i} className="flex gap-2">
              <span className="text-indigo-400">•</span>
              <span className="min-w-0">{inline(line.slice(2))}</span>
            </div>
          )
        if (line.startsWith("> "))
          return (
            <blockquote
              key={i}
              className="my-2 border-l-2 border-indigo-400 pl-3"
            >
              {inline(line.slice(2))}
            </blockquote>
          )
        return (
          <div className="min-h-2" key={i}>
            {inline(line)}
          </div>
        )
      })}
    </div>
  )
}
