"use client"

import { DraftTranslation } from "./draft-translation"
import { PlainPostEditor } from "./plain-post-editor"
import { userCanTeach } from "@/lib/auth/roles"
import { TopicAudioEditor, type Clip } from "@/components/topic/lesson-audio"

import * as React from "react"
import Link from "@/components/common/link"
import { useRouter } from "@/lib/router/navigation"
import { AlertCircle, Plus, Trash2, X } from "lucide-react"

import { TagInput } from "@/components/common/tag-input"
import {
  CaptchaChallenge,
  type CaptchaChallengeHandle,
} from "@/components/auth/captcha-field"
import { CategoryQuickSelector } from "@/components/topic/category-selector"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api/client"
import type {
  ImageInfo,
  SiteConfig,
  Topic,
  TopicAttachment,
  Category,
  UserSummary,
} from "@/lib/api/types"
import { useI18n, usePortalText } from "@/lib/i18n/provider"
import { formatDate } from "@/lib/format"
import {
  getFirstCategoryId,
  hasCategory,
  filterCategoryTree,
} from "@/lib/categories"
import { useToastActions } from "@/lib/toast"

type TopicCreateFormState = {
  type: number
  categoryId: number
  title: string
  tags: string[]
  contentType: "html" | "markdown" | "text"
  content: string
  hideContent: string
  imageList: ImageInfo[]
  vote: TopicVoteForm | null
  bountyScore?: number
  attachmentIds: string[]
}

type TopicVoteForm = {
  type: 1 | 2
  title: string
  expiredAt: number
  voteNum: number
  options: Array<{ content: string }>
}

const DEFAULT_ATTACHMENT_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.zip,.rar,.7z,.tar,.gz"

function titleForType(type: number, t: ReturnType<typeof useI18n>["t"]) {
  if (type === 1) return t("pages.topic.create.tweet")
  if (type === 2) return t("pages.topic.create.qa")
  return t("pages.topic.create.post")
}

function publishLabelForType(type: number, t: ReturnType<typeof useI18n>["t"]) {
  if (type === 1) return t("pages.topic.create.tweetBtn")
  if (type === 2) return t("pages.topic.create.qaBtn")
  return t("pages.topic.create.postBtn")
}

function categoryTypeMatches(topicType: number) {
  return (node: Category) =>
    topicType === 2 ? node.type === "qa" : node.type !== "qa"
}

function createInitialForm({
  type,
  categoryId,
  contentType,
}: {
  type: number
  categoryId: number
  contentType: TopicCreateFormState["contentType"]
}): TopicCreateFormState {
  return {
    type,
    categoryId,
    title: "",
    tags: [],
    contentType,
    content: "",
    hideContent: "",
    imageList: [],
    vote: null,
    bountyScore: undefined,
    attachmentIds: [],
  }
}

function TopicAttachmentField({
  value,
  config,
  uploading,
  onUploadingChange,
  onChange,
}: {
  value: TopicAttachment[]
  config?: SiteConfig["attachmentConfig"]
  uploading: boolean
  onUploadingChange: (value: boolean) => void
  onChange: (value: TopicAttachment[]) => void
}) {
  const { t } = useI18n()
  const { catchError } = useToastActions()
  const inputRef = React.useRef<HTMLInputElement>(null)
  const maxCount = config?.maxCount ?? 5
  const maxSizeMB = config?.maxSizeMB ?? 10
  const accept =
    Array.isArray(config?.allowedTypes) && config.allowedTypes.length
      ? config.allowedTypes.join(",")
      : DEFAULT_ATTACHMENT_ACCEPT

  async function upload(file: File) {
    onUploadingChange(true)
    try {
      const body = new FormData()
      body.append("file", file, file.name)
      body.append("downloadScore", "0")
      const attachment = await apiFetch<TopicAttachment>(
        "/api/attachment/upload",
        {
          method: "POST",
          body,
        }
      )
      onChange([...value, attachment])
    } catch (error) {
      catchError(error)
    } finally {
      onUploadingChange(false)
    }
  }

  async function updateScore(
    attachment: TopicAttachment,
    downloadScore: number
  ) {
    onChange(
      value.map((item) =>
        item.id === attachment.id ? { ...item, downloadScore } : item
      )
    )
    try {
      await apiFetch<null>("/api/attachment/update_download_score", {
        method: "POST",
        body: { id: attachment.id, downloadScore },
      })
    } catch (error) {
      catchError(error)
    }
  }

  return (
    <div className="rounded-md border border-dashed bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {t("pages.topic.create.attachment.label")}
        </span>
        <span className="text-xs text-muted-foreground">
          {t("pages.topic.create.attachment.limitHint", {
            maxCount,
            maxSizeMB,
          })}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || value.length >= maxCount}
          onClick={() => inputRef.current?.click()}
        >
          {t("pages.topic.create.attachment.add")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void upload(file)
            event.currentTarget.value = ""
          }}
        />
      </div>
      {uploading ? (
        <div className="mt-2 text-xs text-muted-foreground">
          {t("pages.topic.create.attachmentUploading")}
        </div>
      ) : null}
      {value.length ? (
        <ul className="mt-2 space-y-2 text-sm">
          {value.map((attachment, index) => (
            <li
              key={attachment.id || index}
              className="flex flex-col gap-2 rounded border bg-background p-2 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {attachment.fileName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {attachment.fileSize || 0} B
                </span>
              </div>
              <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {t("pages.topic.create.attachment.scorePlaceholder")}
                <Input
                  type="number"
                  min="0"
                  step="1"
                  className="h-8 w-20"
                  value={attachment.downloadScore ?? 0}
                  onChange={(event) =>
                    void updateScore(
                      attachment,
                      Math.max(0, Number(event.currentTarget.value) || 0)
                    )
                  }
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-destructive"
                aria-label={t("pages.topic.create.attachment.remove")}
                onClick={() =>
                  onChange(value.filter((_, itemIndex) => itemIndex !== index))
                }
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function defaultVote(): TopicVoteForm {
  return {
    type: 1,
    title: "",
    expiredAt: Date.now() + 24 * 60 * 60 * 1000,
    voteNum: 1,
    options: [{ content: "" }, { content: "" }],
  }
}

function cloneVote(vote: TopicVoteForm): TopicVoteForm {
  return {
    type: vote.type === 2 ? 2 : 1,
    title: vote.title || "",
    expiredAt: vote.expiredAt || Date.now() + 24 * 60 * 60 * 1000,
    voteNum: Number(vote.voteNum) || (vote.type === 2 ? 2 : 1),
    options:
      vote.options && vote.options.length >= 2
        ? vote.options.map((option) => ({ content: option.content || "" }))
        : [{ content: "" }, { content: "" }],
  }
}

function VoteEditor({
  vote,
  onChange,
}: {
  vote: TopicVoteForm
  onChange: (vote: TopicVoteForm) => void
}) {
  const { t } = useI18n()
  const dateValue = new Date(vote.expiredAt).toISOString().slice(0, 16)

  return (
    <div className="mt-2 space-y-3 rounded-md border bg-background p-3">
      <Input
        value={vote.title}
        placeholder={t("pages.topic.create.vote.titlePlaceholder")}
        onChange={(event) =>
          onChange({ ...vote, title: event.currentTarget.value })
        }
      />
      <div className="space-y-2">
        {vote.options.map((option, index) => (
          <div key={index} className="flex items-center gap-2">
            <span className="w-5 text-xs text-muted-foreground">
              {index + 1}.
            </span>
            <Input
              value={option.content}
              placeholder={t("pages.topic.create.vote.optionPlaceholder", {
                index: index + 1,
              })}
              onChange={(event) =>
                onChange({
                  ...vote,
                  options: vote.options.map((item, itemIndex) =>
                    itemIndex === index
                      ? { content: event.currentTarget.value }
                      : item
                  ),
                })
              }
            />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={vote.options.length <= 2}
              onClick={() =>
                onChange({
                  ...vote,
                  options: vote.options.filter(
                    (_, itemIndex) => itemIndex !== index
                  ),
                  voteNum: Math.min(vote.voteNum, vote.options.length - 1),
                })
              }
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={vote.options.length >= 20}
        onClick={() =>
          onChange({ ...vote, options: [...vote.options, { content: "" }] })
        }
      >
        <Plus className="h-4 w-4" />
        {t("pages.topic.create.vote.addOption")}
      </Button>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={vote.type === 1 ? "default" : "outline"}
          onClick={() => onChange({ ...vote, type: 1, voteNum: 1 })}
        >
          {t("pages.topic.create.vote.single")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={vote.type === 2 ? "default" : "outline"}
          onClick={() =>
            onChange({ ...vote, type: 2, voteNum: Math.max(2, vote.voteNum) })
          }
        >
          {t("pages.topic.create.vote.multipleShort")}
        </Button>
        {vote.type === 2 ? (
          <>
            <span className="text-xs text-muted-foreground">
              {t("pages.topic.create.vote.voteNum")}
            </span>
            <Input
              type="number"
              min="1"
              max={vote.options.length}
              className="h-8 w-20"
              value={vote.voteNum}
              onChange={(event) =>
                onChange({
                  ...vote,
                  voteNum: Number(event.currentTarget.value) || 1,
                })
              }
            />
          </>
        ) : null}
      </div>
      <Input
        type="datetime-local"
        value={dateValue}
        onChange={(event) =>
          onChange({
            ...vote,
            expiredAt: new Date(event.currentTarget.value).getTime(),
          })
        }
      />
    </div>
  )
}

function VoteEditorModal({
  open,
  editing,
  vote,
  onOpenChange,
  onChange,
  onConfirm,
}: {
  open: boolean
  editing: boolean
  vote: TopicVoteForm
  onOpenChange: (open: boolean) => void
  onChange: (vote: TopicVoteForm) => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border bg-background shadow-lg">
        <div className="border-b px-4 py-3 text-lg font-semibold">
          {editing
            ? t("pages.topic.create.vote.editTitle")
            : t("pages.topic.create.vote.addTitle")}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <VoteEditor vote={vote} onChange={onChange} />
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t("dialog.cancel")}
          </Button>
          <Button type="button" onClick={onConfirm}>
            {t("dialog.ok")}
          </Button>
        </div>
      </div>
    </div>
  )
}

function validateVote(
  vote: TopicVoteForm | null,
  t: ReturnType<typeof useI18n>["t"],
  msgWarning: (message: string) => void
) {
  if (!vote) return true
  if (!vote.title.trim()) {
    msgWarning(t("pages.topic.create.vote.validateTitle"))
    return false
  }
  if (!vote.expiredAt || vote.expiredAt <= Date.now()) {
    msgWarning(t("pages.topic.create.vote.validateExpiredAt"))
    return false
  }
  const options = vote.options
    .map((option) => option.content.trim())
    .filter(Boolean)
  if (options.length < 2) {
    msgWarning(t("pages.topic.create.vote.validateOptionCount"))
    return false
  }
  if (
    new Set(options.map((item) => item.toLowerCase())).size !== options.length
  ) {
    msgWarning(t("pages.topic.create.vote.validateOptionDuplicate"))
    return false
  }
  if (vote.type === 2 && (vote.voteNum <= 0 || vote.voteNum > options.length)) {
    msgWarning(t("pages.topic.create.vote.validateVoteNum"))
    return false
  }
  return true
}

export function TopicCreateForm({
  currentUser,
  config,
  categoryId,
  categories,
  type,
}: {
  currentUser: UserSummary
  config: SiteConfig | null
  categoryId: number
  categories: Category[]
  type: number
}) {
  const tr=usePortalText()
  const router = useRouter()
  const canTeach = userCanTeach(currentUser)
  const { t, locale } = useI18n()
  const { catchError, msgWarning } = useToastActions()
  const captchaRef = React.useRef<CaptchaChallengeHandle>(null)
  const lastSubmitAtRef = React.useRef(0)
  const [clips, setClips] = React.useState<Clip[]>([])
  const [audioBusy, setAudioBusy] = React.useState(false)
  const [publishing, setPublishing] = React.useState(false)
  const [attachmentList, setAttachmentList] = React.useState<TopicAttachment[]>(
    []
  )
  const [attachmentUploading, setAttachmentUploading] = React.useState(false)
  const [simpleEditorUploading, setSimpleEditorUploading] =
    React.useState(false)
  const [voteModalOpen, setVoteModalOpen] = React.useState(false)
  const [voteEditing, setVoteEditing] = React.useState(false)
  const [voteDraft, setVoteDraft] = React.useState<TopicVoteForm>(defaultVote())
  const [form, setForm] = React.useState<TopicCreateFormState>(() =>
    createInitialForm({
      type,
      categoryId: categoryId || config?.defaultCategoryId || 0,
      contentType: "text",
    })
  )

  const allowAudio = form.type===0 || (form.type===2 && canTeach)
  const draftKey = "talkami:post:"+currentUser.id+":"+type
  const [draft,setDraft] = React.useState<Pick<TopicCreateFormState,"title"|"content"|"contentType"|"categoryId"|"type">>()
  React.useEffect(()=>{
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey)||"null")
      if (saved && typeof saved.title==="string" && typeof saved.content==="string" &&
          (saved.type===type || (type!==1 && [0,2].includes(saved.type))) &&
          ["html","text","markdown"].includes(saved.contentType)) setDraft(saved)
    } catch {}
  },[draftKey])
  const edited = React.useRef(false)
  const published = React.useRef(false)
  const pendingSave = React.useRef<() => void>(()=>{})
  React.useEffect(()=>()=>pendingSave.current(),[draftKey])
  React.useEffect(()=>{
    const {title,content,type,categoryId,contentType} = form
    if (!title && (!content || content==="<p></p>")) {
      if (edited.current) {
        try {sessionStorage.removeItem(draftKey)} catch {}
        pendingSave.current = ()=>{}
      }
      return
    }
    edited.current = true
    setDraft(undefined)
    function save() {
      if (!published.current) try {
        sessionStorage.setItem(draftKey,JSON.stringify({title,content,type,categoryId,contentType}))
      } catch {}
    }
    pendingSave.current = save
    const timer = setTimeout(save,500)
    window.addEventListener("pagehide",save)
    return ()=>{clearTimeout(timer);window.removeEventListener("pagehide",save)}
  },[draftKey,form])
  const chosenBoards = React.useRef(new Map<number, number>())
  function switchMode(next: number) {
    if (next === form.type) return
    chosenBoards.current.set(form.type, effectiveCategoryId)
    updateForm({type: next, categoryId: chosenBoards.current.get(next) ?? categoryId ?? 0})
  }
  const titleLength = Array.from(form.title).length
  const titleTooLong = form.type !== 1 && titleLength > 128
  const canAsk = Boolean(config?.modules?.qa)
  const canPost = Boolean(config?.modules?.topic)
  const modes = form.type!==1 && <div className="inline-flex rounded-full bg-muted p-1">
    {[0,2].filter(n=>n===2?canAsk:canPost).map(n=>
      <button key={n} type="button" aria-pressed={form.type===n} disabled={publishing||audioBusy||attachmentUploading||simpleEditorUploading}
        className="whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold aria-pressed:bg-background aria-pressed:text-indigo-600 aria-pressed:shadow-sm"
        onClick={()=>switchMode(n)}>{locale.startsWith("my")?(n===2?"မေးခွန်း":"ပို့စ်"):n===2?tr("提问"):tr("发帖")}</button>)}
  </div>

  const availableNodes = React.useMemo(
    () => filterCategoryTree(categories, categoryTypeMatches(form.type)),
    [form.type, categories]
  )
  const effectiveCategoryId = hasCategory(availableNodes, form.categoryId)
    ? form.categoryId
    : getFirstCategoryId(availableNodes)
  const noQaCategoriesAvailable = form.type === 2 && availableNodes.length === 0
  const isNeedEmailVerify = Boolean(
    config?.createTopicEmailVerified && !currentUser.emailVerified
  )
  const featureDisabledMessage = config
    ? form.type === 1 && !config.modules?.tweet
      ? t("pages.topic.create.tweetFeatureDisabled")
      : form.type === 2 && !config.modules?.qa
        ? t("pages.topic.create.qaFeatureDisabled")
        : form.type === 0 && !config.modules?.topic
          ? t("pages.topic.create.topicFeatureDisabled")
          : null
    : null

  function updateForm(next: Partial<TopicCreateFormState>) {
    setForm((current) => ({ ...current, ...next }))
  }

  async function publish(
    captcha?: ReturnType<CaptchaChallengeHandle["getCaptcha"]>
  ) {
    if (publishing || titleTooLong) return
    const now = Date.now()
    if (now - lastSubmitAtRef.current < 500) {
      return
    }
    lastSubmitAtRef.current = now
    if (form.type === 2 && !hasCategory(availableNodes, effectiveCategoryId)) {
      msgWarning(t("pages.topic.create.noQaCategorySubmit"))
      return
    }
    if (simpleEditorUploading) {
      msgWarning(t("component.textEditor.pleaseWait"))
      return
    }
    if (audioBusy) {
      msgWarning(tr("请等待音频上传完成"))
      return
    }
    if (attachmentUploading) {
      msgWarning(t("pages.topic.create.attachmentUploading"))
      return
    }
    if (form.type !== 2 && !validateVote(form.vote, t, msgWarning)) {
      return
    }

    setPublishing(true)
    try {
      const data = await apiFetch<Topic>("/api/topic/create", {
        method: "POST",
        body: {
          ...form,
          lessonAudio: allowAudio ? clips.map(c=>c.key).join("\n") : "",
          categoryId: effectiveCategoryId,
          bountyScore: form.type===2 ? Number(form.bountyScore)||0 : 0,
          hideContent: form.type===0 ? form.hideContent : "",
          attachmentIds:
            form.type === 0 ? attachmentList.map((item) => item.id) : [],
          vote: form.type !== 2 && form.vote
            ? {
                ...form.vote,
                voteNum: form.vote.type === 1 ? 1 : form.vote.voteNum,
                options: form.vote.options.map((option) => ({
                  content: option.content.trim(),
                })),
              }
            : null,
          captchaId: captcha?.captchaId || "",
          captchaCode: captcha?.captchaCode || "",
          captchaProtocol: captcha?.captchaProtocol || 2,
        },
      })
      published.current = true
      try {sessionStorage.removeItem(draftKey)} catch {}
      router.push(`/topic/${data.id}`)
    } catch (error) {
      catchError(error)
      setPublishing(false)
      captchaRef.current?.reset()
    }
  }

  function submit() {
    if (config?.topicCaptcha) {
      void captchaRef.current?.open()
      return
    }
    void publish()
  }

  function showVoteEditor(vote?: TopicVoteForm | null) {
    setVoteEditing(Boolean(vote))
    setVoteDraft(vote ? cloneVote(vote) : defaultVote())
    setVoteModalOpen(true)
  }

  function confirmVote() {
    if (!validateVote(voteDraft, t, msgWarning)) {
      return
    }
    updateForm({
      vote: {
        ...voteDraft,
        type: voteDraft.type === 2 ? 2 : 1,
        voteNum: voteDraft.type === 1 ? 1 : voteDraft.voteNum,
        options: voteDraft.options.map((option) => ({
          content: option.content.trim(),
        })),
      },
    })
    setVoteModalOpen(false)
  }

  if (featureDisabledMessage) {
    return (
      <Alert>
        <AlertCircle className="h-4 w-4 shrink-0" />
        {modes}
        <AlertTitle>{featureDisabledMessage}</AlertTitle>
      </Alert>
    )
  }

  if (isNeedEmailVerify) {
    return (
      <Alert>
        <AlertCircle className="h-4 w-4 shrink-0" />
        <AlertTitle>{t("pages.topic.create.needEmailTitle")}</AlertTitle>
        <AlertDescription>
          {t("pages.topic.create.needEmailBody")}
          <Link href="/user/profile/account" className="text-primary">
            {t("pages.topic.create.goVerify")}
          </Link>
        </AlertDescription>
      </Alert>
    )
  }

  if (noQaCategoriesAvailable) {
    return (
      <Alert>
        <AlertCircle className="h-4 w-4 shrink-0" />
        {modes}
        <AlertTitle>{t("pages.topic.create.noQaCategoryTitle")}</AlertTitle>
        <AlertDescription>
          {t("pages.topic.create.noQaCategoryDescription")}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <>
      <div className="publish-form mx-auto !max-w-2xl !rounded-none !px-4 !pt-0 pb-28 min-h-[85dvh]">
        <div className="form-title sticky top-0 z-20 -mx-4 !mb-4 !grid grid-cols-[1fr_auto_1fr] items-center gap-1 bg-background/95 px-3 !py-2 backdrop-blur-xl">
          <button type="button" className="grid size-10 place-items-center rounded-full hover:bg-muted" aria-label={tr("取消")} onClick={()=>window.history.state?.idx>0?router.back():router.push("/topics")}><X size={21}/></button>
          {form.type===1 ? titleForType(form.type,t) : modes}
          <div aria-hidden="true" />
        </div>
        {draft && <div className="mb-3 flex flex-wrap justify-between gap-2 rounded-xl bg-muted p-3 text-sm">
          <button type="button" className="font-medium text-primary" onClick={()=>{
            const {title,content,categoryId,type,contentType}=draft
            let plain = content
            if (contentType==="html") {
              const template = document.createElement("template")
              template.innerHTML = content
              template.content.querySelectorAll("br,p,div,li").forEach(node=>node.after("\n"))
              plain = template.content.textContent?.trim() || ""
            }
            updateForm({title,content:plain,categoryId,type,contentType:"text"})
            setDraft(undefined)
          }}>{tr("恢复文字草稿")}</button>
          <button type="button" onClick={()=>{setDraft(undefined);try{sessionStorage.removeItem(draftKey)}catch{}}}>{tr("丢弃草稿")}</button>
        </div>}
        {form.type===2 && ((!canTeach && clips.length>0) || attachmentList.length>0 || form.vote) && <p className="mb-3 text-sm text-muted-foreground">{tr("切换到提问时，投票、附件和课程音频仅保留在普通帖中")}</p>}
        {form.type !== 1 ? (
          <div className="field">
            <Input className="h-12 rounded-none border-0 bg-transparent px-0 !text-xl font-semibold shadow-none focus-visible:ring-0"
              aria-invalid={titleTooLong}
              aria-describedby="topic-title-count"
              value={form.title}
              placeholder={form.type===2?tr("问题标题"):t("pages.topic.create.titlePlaceholder")}
              onChange={(event) =>
                updateForm({ title: event.currentTarget.value })
              }
            />
            <div hidden={!titleTooLong&&titleLength<100} id="topic-title-count" className={titleTooLong?"mt-1 text-right text-xs text-destructive":"mt-1 text-right text-xs text-muted-foreground"}>
              {titleTooLong && tr("标题最多 128 个字")} {titleLength}/128
            </div>
            {form.title.trim()&&<DraftTranslation owner={currentUser.id} title value={form.title} apply={title=>updateForm({title})}/>}
          </div>
        ) : null}

        <PlainPostEditor allowImages={canTeach} content={form.content} images={form.imageList}
          disabled={publishing} onBusy={setSimpleEditorUploading}
          placeholder={form.type===2?tr("请描述你的问题"):tr("分享你的想法…")}
          onText={content=>updateForm({content})} onImages={imageList=>updateForm({imageList})}/>
        <div hidden={!form.content.trim()} className="mb-3"><DraftTranslation owner={currentUser.id} value={form.content} apply={content=>updateForm({content})}/></div>
        {allowAudio && <TopicAudioEditor allowUpload={canTeach} clips={clips} onChange={setClips} onBusy={setAudioBusy}/>}
        <div className="mt-4 border-t py-3">
          <CategoryQuickSelector
            value={effectiveCategoryId}
            categories={availableNodes}
            onChange={(categoryId) => updateForm({ categoryId })}
          />
        </div>

        <details className="mb-3 rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-sm text-muted-foreground">{tr("更多设置")}</summary>
        <div className="field">
          <TagInput
            value={form.tags}
            recommendTags={config?.recommendTags}
            placeholder={t("component.tagInput.placeholder")}
            onChange={(tags) => updateForm({ tags })}
          />
        </div>

        {form.type === 2 && config?.enableQaBounty ? (
          <div className="field rounded-md border border-dashed bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t("pages.topic.create.bountyLabel")}
              </span>
              <Input
                value={form.bountyScore ?? ""}
                type="number"
                min="0"
                step="1"
                placeholder={t("pages.topic.create.bountyPlaceholder")}
                className="w-38"
                onChange={(event) =>
                  updateForm({
                    bountyScore: Number(event.currentTarget.value) || 0,
                  })
                }
              />
            </div>
          </div>
        ) : null}

        {canTeach && form.type === 0 && config?.attachmentConfig?.enabled ? (
          <div className="field">
            <TopicAttachmentField
              value={attachmentList}
              config={config.attachmentConfig}
              uploading={attachmentUploading}
              onUploadingChange={setAttachmentUploading}
              onChange={setAttachmentList}
            />
          </div>
        ) : null}

        {form.type !== 2 ? (
          <div className="field rounded-md border border-dashed bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              {!form.vote ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => showVoteEditor()}
                >
                  {t("pages.topic.create.vote.addEntry")}
                </Button>
              ) : (
                <>
                  <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                    {t("pages.topic.create.vote.added")}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => showVoteEditor(form.vote)}
                  >
                    {t("pages.topic.create.vote.edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => updateForm({ vote: null })}
                  >
                    {t("pages.topic.create.vote.remove")}
                  </Button>
                </>
              )}
            </div>
            {form.vote ? (
              <div className="mt-2 rounded-md border bg-background px-2 py-2 text-xs text-muted-foreground">
                <div>{form.vote.title}</div>
                <div className="mt-1">
                  {form.vote.type === 1
                    ? t("pages.topic.create.vote.single")
                    : t("pages.topic.create.vote.multiple", {
                        num: form.vote.voteNum,
                      })}
                  {" · "}
                  {form.vote.options.length}{" "}
                  {t("pages.topic.create.vote.optionsCount")}
                </div>
                <div className="mt-1">
                  {t("pages.topic.create.vote.expiredAt")}:{" "}
                  {formatDate(form.vote.expiredAt)}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        </details>
          <div className="form-footer sticky bottom-0 z-20 -mx-4 mt-4 border-t border-border bg-background px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"><Button aria-label={publishLabelForType(form.type,t)} className="h-12 w-full rounded-xl bg-teal-700 text-base font-semibold text-white hover:bg-teal-800"
            type="button"
            disabled={
              titleTooLong || audioBusy || publishing || attachmentUploading || simpleEditorUploading
            }
            onClick={submit}
          >
            {tr("发布")}
          </Button></div>

      </div>
      <VoteEditorModal
        open={voteModalOpen}
        editing={voteEditing}
        vote={voteDraft}
        onOpenChange={setVoteModalOpen}
        onChange={setVoteDraft}
        onConfirm={confirmVote}
      />
      <CaptchaChallenge
        ref={captchaRef}
        onVerified={() => {
          const captcha = captchaRef.current?.getCaptcha()
          void publish(captcha)
        }}
      />
    </>
  )
}
