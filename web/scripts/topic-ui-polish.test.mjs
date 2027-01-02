import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const source = file => readFileSync(new URL("../components/"+file, import.meta.url), "utf8")

test("read card is tinted only, not desaturated",()=>{
  const list=source("topic/topic-list-item.tsx")
  assert.equal((list.match(/data-read=\{read\}/g)||[]).length,2)
  assert.equal((list.match(/bg-\[#f7faf9\]/g)||[]).length,2)
  assert.doesNotMatch(list,/\bgrayscale\b/)
  assert.match(list,/lastCommentTime\|\|topic\.createTime/)
})
test("publishing stays below the editor with the existing submit checks",()=>{
  const create=source("topic/topic-create-form.tsx")
  assert.ok(create.indexOf("form-footer sticky bottom-0")>create.indexOf("</details>"))
  assert.ok(create.indexOf("form-footer sticky bottom-0")>create.indexOf("<PlainPostEditor"))
  assert.match(create,/titleTooLong \|\| audioBusy \|\| publishing \|\| attachmentUploading \|\| simpleEditorUploading/)
  assert.match(create,/onClick=\{submit\}/)
})
test("lesson playback uses custom controls and avoids downloading entire long clips",()=>{
  const audio=source("topic/lesson-audio.tsx")
  assert.match(audio,/<VoiceBubble src=\{src\} stream preload=/)
  assert.match(audio,/else if\(!stream&&!localUrl.current/)
  assert.match(audio,/onError=\{\(\)=>\{setActive\(false\);setFailed\(true\)/)
  assert.match(audio,/type="range" aria-label=/)
  assert.match(audio,/audio\.current\.playbackRate=v/)
})
test("both comment levels expose direct translation next to report",()=>{
  const comments=source("comment/index.tsx")
  assert.equal((comments.match(/<CommentTranslateButton comment=\{comment\}/g)||[]).length,2)
  assert.match(comments,/<CommentTranslateButton comment=\{comment\} owner=\{currentUser\?\.id\} small\/>\s*\{currentUser\?\.id !== comment\.user\.id/)
  assert.match(comments,/comment\.contentType==="text"\?\{title:comment\.content\}/)
  const topic=source("topic/topic-manage-menu.tsx")
  assert.match(topic,/setTranslate\(true\)[\s\S]+setReportOpen\(true\)/)
})
