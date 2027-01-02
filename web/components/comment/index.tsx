"use client"

import { CommentActions } from "./comment-actions"
import { TopicTranslation } from "@/components/topic/topic-translation"
import { MessageBar, ReplyStrip } from "@/components/message-bar"
import { AudioInput, VoiceBubble, TeacherContext, LessonContext, TopicVoiceContext, type Clip } from "@/components/topic/lesson-audio"

import * as React from "react"
import Link from "@/components/common/link"
import { usePathname } from "@/lib/router/navigation"
import {
  ChevronRight, ImagePlus, X,
  Flag, Languages,
  LogIn,
  MessageCircle, Plus,
  ThumbsUp,
  Trash2,
} from "lucide-react"

import { TeacherBadge } from "@/components/topic/teacher-badge"
import { UserAvatar } from "@/components/common/avatar"
import {
  ConfirmDialog,
  type ConfirmDialogState,
} from "@/components/common/confirm-dialog"
import { EmptyState } from "@/components/common/empty-state"
import {
  HtmlImagePreview,
  PreviewableImage,
} from "@/components/common/image-preview"
import { LoadMoreButton } from "@/components/common/load-more"
import { UserReportDialog } from "@/components/common/user-report-dialog"
import {
  TextEditor,
  type TextEditorRef,
} from "@/components/comment/text-editor"
import { apiFetch, toFormData } from "@/lib/api/client"
import type { Comment, EntityId, ImageInfo, PageData } from "@/lib/api/types"
import { PERMISSIONS } from "@/lib/auth/permissions.generated"
import { uploadCommunityImage } from "@/components/editor/upload"
import { userCanTeach, userHasPermission } from "@/lib/auth/roles"
import { prettyDate } from "@/lib/format"
import { useI18n, usePortalText } from "@/lib/i18n/provider"
import { useAppConfig, useCurrentUser } from "@/components/app/app-provider"
import { buildSigninHref, toast, useToastActions } from "@/lib/toast"
import { cn } from "@/lib/utils"

type EntityType = "topic" | "article" | "comment" | string

type ReplyValue = {
  voice?: Clip
  content: string
  imageList: ImageInfo[]
}

function imageSrc(image: ImageInfo) {
  return image.url || image.preview || ""
}

function commentContent(comment: Comment, size: "normal" | "small" = "normal") {
  if (!comment.content || (comment.voiceUrl && comment.content === '语音回复') || (comment.imageList?.length && comment.content === '图片回复')) {
    return null
  }

  const className = cn(
    "content mb-0 whitespace-pre-wrap text-foreground",
    size === "normal"
      ? "mt-2.5 text-[15px] leading-7"
      : "mt-1.5 text-sm leading-6"
  )

  if (comment.contentType === "text") {
    return <div className={className}>{comment.content}</div>
  }

  return <HtmlImagePreview html={comment.content} className={className} />
}

function CommentTranslateButton({comment,owner,small=false}:{comment:Comment;owner?:string;small?:boolean}) {
  const tr=usePortalText()
  const [open,setOpen]=React.useState(false)
  if(!owner || !comment.content?.trim() || (comment.voiceUrl && comment.content==="语音回复") || (comment.imageList?.length && comment.content==="图片回复")) return null
  return <>
    <button type="button" className={cn("flex min-h-8 items-center gap-1 text-muted-foreground hover:text-primary",small?"text-xs":"text-[13px]")}
      onClick={()=>setOpen(true)}><Languages className={small?"size-3":"size-3.5"}/>{tr("翻译")}</button>
    {open && <TopicTranslation topic={comment.contentType==="text"?{title:comment.content}:{content:comment.content}} owner={owner} label={tr("翻译评论")} close={()=>setOpen(false)}/>}
  </>
}

function CommentImages({
  images,
  size = "normal",
}: {
  images?: ImageInfo[]
  size?: "normal" | "small" | "quote"
}) {
  const topicContext=React.useContext(TopicVoiceContext)
  if (!images?.length) {
    return null
  }

  const topic=Boolean(topicContext)
  const wide=topic && size!=="quote"
  const imageClass=wide?"block !w-full !max-w-none !h-auto object-contain hover:scale-100":size==="quote"?"size-12 object-cover":"size-[72px] object-cover"
  return (
    <div className={cn("mt-2 grid grid-cols-1 gap-2",wide?size==="normal"?"-ml-[54px] -mr-3 md:-ml-[58px] md:-mr-4":"-ml-[92px] -mr-5 md:-ml-[96px] md:-mr-6":"flex flex-wrap")}>
      {images.map((image, index) => (
        <PreviewableImage
          key={`${imageSrc(image)}-${index}`}
          src={imageSrc(image)} loading="lazy" decoding="async"
          previewSrcList={images.map(imageSrc)}
          initialIndex={index}
          alt=""
          className={cn(
            imageClass,
            "cursor-zoom-in hover:scale-100"
          )}
        />
      ))}
    </div>
  )
}

function useCommentActions() {
  const { t } = useI18n()
  const { catchError, msgSignIn } = useToastActions()
  const currentUser = useCurrentUser()

  return {
    t,
    currentUser,
    catchError,
    msgSignIn,
  }
}

function TopicReplyBar({value,onText,onVoice,onImages,busy,onBusy,onSubmit}:{value:ReplyValue;onText:(v:string)=>void;onVoice:(v?:Clip)=>void;onImages:(v:ImageInfo[])=>void;busy:boolean;onBusy:(v:boolean)=>void;onSubmit:()=>void}) {
  const tr=usePortalText()
  const user=useCurrentUser()
  const teacher=userCanTeach(user)
  const [more,setMore]=React.useState(false)
  const [recording,setRecording]=React.useState(false)
  const [audioUpload,setAudioUpload]=React.useState(false)
  const {catchError}=useToastActions()
  const imageInput=React.useRef<HTMLInputElement>(null)
  const [uploading,setUploading]=React.useState(false)
  async function addImages(files:FileList|null) {
    if(!teacher||!files||uploading)return
    setUploading(true)
    try {
      const next=[...value.imageList]
      for(const file of Array.from(files).slice(0,Math.max(0,9-next.length))) {
        next.push(await uploadCommunityImage(file,true))
        onImages([...next])
      }
    } catch(error){catchError(error)} finally{setUploading(false)}
  }
  const locked=busy||uploading||audioUpload
  return <>
    {!!value.imageList.length && <div className="flex flex-wrap gap-2 px-2 py-2">{value.imageList.map((image,i)=><div key={i} className="relative"><img src={imageSrc(image)} alt="" className="size-14 rounded-lg object-cover"/><button type="button" disabled={uploading||busy} aria-label={tr("移除图片")} onClick={()=>onImages(value.imageList.filter((_,index)=>index!==i))} className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-background border"><X size={13}/></button></div>)}</div>}
    {teacher && more && <div className="mb-2 flex items-center gap-3 rounded-2xl bg-background px-3 py-1 shadow-sm">
      <input hidden ref={imageInput} type="file" accept="image/*" multiple
        onChange={e=>{void addImages(e.target.files);e.target.value=""}}/>
      <button type="button" disabled={locked||value.imageList.length>=9} aria-label={tr("添加图片")}
        className="grid size-10 place-items-center rounded-full hover:bg-muted disabled:opacity-40"
        onClick={()=>imageInput.current?.click()}><ImagePlus size={20}/></button>
      {!value.voice && <AudioInput lesson compact disabled={locked} onBusy={setAudioUpload}
        onChange={voice=>{onVoice(voice);setMore(false)}}/>}
    </div>}
    {uploading&&<p role="status" className="px-3 text-xs text-muted-foreground">{tr("正在上传图片…")}</p>}
    <MessageBar owner={String(user?.id||"")} text={value.content} onText={onText} maxLength={5000}
      disabled={busy&&!recording} pending={uploading||audioUpload} recording={recording}
      onRecording={active=>{setRecording(active);onBusy(active);if(active)setMore(false)}}
      attachmentPreview={value.voice && <div className="flex items-center gap-2">
      <VoiceBubble src={value.voice.url}/>
      <button type="button" aria-label={tr("移除附件")} className="grid size-10 place-items-center" disabled={busy} onClick={()=>onVoice()}><X size={16}/></button>
    </div>}
      onVoice={onVoice} hasAttachment={!!value.voice||!!value.imageList.length}
      onSend={()=>{setMore(false);onSubmit()}}
      extras={teacher && <button type="button" aria-label={tr("更多设置")} aria-expanded={more} disabled={locked}
        className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted" onClick={()=>setMore(!more)}>
        {more?<X size={19}/>:<Plus size={21}/>}
      </button>}/>
  </>
}

type ReplyTarget = { parentId: number; recipient: Comment; quoteId?: number }
const AuthorOnly = React.createContext(false)
const SelectReply = React.createContext<((target: ReplyTarget) => void) | null>(null)

function chronological(items: Comment[]) {
  return Array.from(new Map(items.map(item => [item.id, item])).values()).sort((a,b) => a.id-b.id)
}

function CommentInput({
  target,
  cancel,
  entityType,
  entityId,
  onCreated,
}: {
  entityType: EntityType
  entityId: EntityId
  target?: ReplyTarget
  cancel: () => void
  onCreated: (comment: Comment) => void
}) {
  const { t } = useI18n()
  const { catchError } = useToastActions()
  const editorRef = React.useRef<TextEditorRef>(null)
  const topicVoice = React.useContext(TopicVoiceContext)
  const [voice, setVoice] = React.useState<Clip>()
  const [busy, setBusy] = React.useState(false)
  const [content, setContent] = React.useState("")
  const [imageList, setImageList] = React.useState<ImageInfo[]>([])
  const [sending, setSending] = React.useState(false)
  const dock = React.useRef<HTMLDivElement>(null)
  const spacer = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const bar = dock.current
    if (!bar) return
    const observer = new ResizeObserver(() => {
      if (spacer.current) spacer.current.style.height = bar.offsetHeight + "px"
    })
    observer.observe(bar)
    const view = window.visualViewport
    const align = () => {
      const inset = view && view.scale===1 ? Math.max(0,window.innerHeight-view.height-view.offsetTop) : 0
      bar.style.bottom = inset+"px"
    }
    align()
    view?.addEventListener("resize",align)
    view?.addEventListener("scroll",align)
    return () => {
      observer.disconnect()
      view?.removeEventListener("resize",align)
      view?.removeEventListener("scroll",align)
    }
  }, [])
  React.useEffect(() => {
    if (target) dock.current?.querySelector("textarea")?.focus({preventScroll:true})
  }, [target])
  const lastClickTimeRef = React.useRef(0)

  async function create() {
    const now = Date.now()
    if (now - lastClickTimeRef.current < 500) {
      return
    }
    lastClickTimeRef.current = now

    if (busy) return
    if (!content.trim() && !voice && !imageList.length) {
      toast.error(t("component.comment.input.pleaseInput"))
      return
    }
    if (sending) {
      return
    }

    setSending(true)
    try {
      const data = await apiFetch<Comment>("/api/comment/create", {
        method: "POST",
        body: toFormData({
          entityType: target ? "comment" : entityType,
          entityId: target?.parentId ?? entityId,
          quoteId: target?.quoteId,
          content: content.trim() || (voice ? "语音回复" : "图片回复"),
          voiceKey: voice?.key || "",
          imageList: imageList.length ? JSON.stringify(imageList) : "",
        }),
      })
      onCreated(data)
      editorRef.current?.reset()
      setContent("")
      setVoice(undefined)
      setImageList([])
      toast.success(t("component.comment.input.publishSuccess"))
    } catch (error) {
      catchError(error)
    } finally {
      setSending(false)
    }
  }

  if(topicVoice) return <div ref={spacer} className="order-last min-h-16">
    <div ref={dock} className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-2xl bg-transparent px-3 pt-1 pb-[max(10px,env(safe-area-inset-bottom))]">
      {target && <ReplyStrip label={String(target.recipient.user.nickname || target.recipient.user.username || target.recipient.user.id)} disabled={sending} cancel={cancel}/>}
      <fieldset disabled={sending} className="min-w-0"><TopicReplyBar value={{content,imageList,voice}} onText={setContent} onVoice={setVoice} onImages={setImageList} busy={busy||sending} onBusy={setBusy} onSubmit={()=>void create()}/></fieldset>
    </div>
  </div>
  return (
    <div className="my-2.5 bg-background">
      <div className="relative box-border overflow-hidden p-0">
        {topicVoice && <AudioInput recordOnly value={voice} onChange={setVoice} onBusy={setBusy}/>}
        <TextEditor
          allowImages={!topicVoice}
          ref={editorRef}
          content={content}
          imageList={imageList}
          height={70}
          focusHeight={100}
          disabled={sending || busy}
          onContentChange={setContent}
          onImageListChange={setImageList}
          onSubmit={() => void create()}
        />
      </div>
    </div>
  )
}

function InlineReplyEditor({
  value,
  onChange,
  onSubmit,
}: {
  value: ReplyValue
  onChange: React.Dispatch<React.SetStateAction<ReplyValue>>
  onSubmit: () => void
}) {
  const editorRef = React.useRef<TextEditorRef>(null)

  React.useEffect(() => {
    window.setTimeout(() => editorRef.current?.focus(), 100)
  }, [])

  const topicVoice = React.useContext(TopicVoiceContext)
  const [busy, setBusy] = React.useState(false)
  if(topicVoice) return <TopicReplyBar value={value} onText={content=>onChange(old=>({...old,content}))} onVoice={voice=>onChange(old=>({...old,voice}))} onImages={imageList=>onChange(old=>({...old,imageList}))} busy={busy} onBusy={setBusy} onSubmit={onSubmit}/>
  return (
    <>
    {topicVoice && <AudioInput recordOnly value={value.voice} onChange={voice => onChange(old => ({ ...old, voice }))} onBusy={setBusy}/>}
    <TextEditor
          allowImages={!topicVoice}
      disabled={busy}
      ref={editorRef}
      content={value.content}
      imageList={value.imageList}
      height={80}
      onContentChange={(content) => onChange({ ...value, content })}
      onImageListChange={(imageList) => onChange({ ...value, imageList })}
      onSubmit={() => { if (!busy) onSubmit() }}
    />
    </>
  )
}

function CommentSubList({
  commentId,
  data,
  replyCount=0,
  onReply,
}: {
  commentId: number
  data: PageData<Comment>
  replyCount?: number
  onReply: (comment: Comment) => void
}) {
  const tr=usePortalText()
  const { t, currentUser, catchError, msgSignIn } = useCommentActions()
  const [replies, setReplies] = React.useState(data)
  const newest = data.results.at(-1)
  React.useEffect(() => {
    if (newest) setReplies(old => ({...old, results: chronological([...old.results, newest])}))
  }, [newest])
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [replyQuoteId, setReplyQuoteId] = React.useState(0)
  const [replyValue, setReplyValue] = React.useState<ReplyValue>({
    content: "",
    imageList: [],
  })
  const [reportComment, setReportComment] = React.useState<Comment | null>(null)
  const [confirmState, setConfirmState] =
    React.useState<ConfirmDialogState>(null)

  async function loadMore() {
    if (loadingMore || !replies.hasMore) {
      return
    }
    setLoadingMore(true)
    try {
      const ret = await apiFetch<PageData<Comment>>("/api/comment/replies", {
        params: { commentId, cursor: replies.cursor || "" },
      })
      setReplies((current) => ({
        cursor: ret.cursor,
        hasMore: ret.hasMore,
        results: chronological([...current.results, ...ret.results]),
      }))
    } catch (error) {
      catchError(error)
    } finally {
      setLoadingMore(false)
    }
  }

  async function toggleLike(comment: Comment) {
    try {
      if (comment.liked) {
        await apiFetch<null>("/api/like/unlike", {
          method: "POST",
          body: toFormData({ entityType: "comment", entityId: comment.id }),
        })
        setReplies((current) => ({
          ...current,
          results: current.results.map((item) =>
            item.id === comment.id
              ? {
                  ...item,
                  liked: false,
                  likeCount: Math.max(0, (item.likeCount || 0) - 1),
                }
              : item
          ),
        }))
      } else {
        await apiFetch<null>("/api/like/like", {
          method: "POST",
          body: toFormData({ entityType: "comment", entityId: comment.id }),
        })
        setReplies((current) => ({
          ...current,
          results: current.results.map((item) =>
            item.id === comment.id
              ? {
                  ...item,
                  liked: true,
                  likeCount: (item.likeCount || 0) + 1,
                }
              : item
          ),
        }))
      }
    } catch (error) {
      catchError(error)
    }
  }

  const selectReply = React.useContext(SelectReply)
  function switchShowReply(comment: Comment) {
    if (!currentUser) {
      msgSignIn()
      return
    }
    if (selectReply) return selectReply({parentId:commentId, recipient:comment, quoteId:comment.id})
    if (replyQuoteId === comment.id) {
      setReplyQuoteId(0)
      setReplyValue({ content: "", imageList: [] })
    } else {
      setReplyQuoteId(comment.id)
    }
  }

  async function submitReply() {
    try {
      const ret = await apiFetch<Comment>("/api/comment/create", {
        method: "POST",
        body: toFormData({
          entityType: "comment",
          entityId: commentId,
          quoteId: replyQuoteId,
          content: replyValue.content.trim() || (replyValue.voice ? "语音回复" : replyValue.imageList.length ? "图片回复" : ""),
          voiceKey: replyValue.voice?.key || "",
          imageList: replyValue.imageList.length
            ? JSON.stringify(replyValue.imageList)
            : "",
        }),
      })
      setReplyQuoteId(0)
      setReplyValue({ content: "", imageList: [] })
      onReply(ret)
    } catch (error) {
      catchError(error)
    }
  }

  async function deleteReply(comment: Comment) {
    try {
      await apiFetch<null>(`/api/comment/delete/${comment.id}`, {
        method: "POST",
      })
      setReplies((current) => ({
        ...current,
        results: current.results.filter((item) => item.id !== comment.id),
      }))
      toast.success(t("component.comment.deleteSuccess"))
    } catch (error) {
      catchError(error)
    }
  }

  function confirmDeleteReply(comment: Comment) {
    setConfirmState({
      description: t("component.comment.deleteConfirm"),
      confirmText: t("component.comment.subList.delete"),
      onConfirm: () => {
        void deleteReply(comment)
      },
    })
  }

  function showReport(comment: Comment) {
    if (!currentUser) {
      msgSignIn()
      return
    }
    setReportComment(comment)
  }

  return (
    <>
      <div className="mt-2 rounded-xl bg-muted/50 px-2 text-sm">
        {replies.results.map((comment) => (
          <div key={comment.id} data-comment-id={comment.id} className="flex scroll-mt-20 py-2">
            <div>
              <UserAvatar user={comment.user} size={24} />
            </div>
            <div className="ml-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={`/user/${comment.user.id}`}
                    className="truncate text-sm text-foreground hover:text-primary"
                  >
                    {comment.user.nickname ||
                      comment.user.username ||
                      comment.user.id}{comment.user.isTeacher && <TeacherBadge />}
                  </Link>
                  {comment.quote ? (
                    <>
                      &nbsp;
                      <span className="text-muted-foreground">
                        {t("component.comment.subList.replyTo")}
                      </span>
                      &nbsp;
                      <Link
                        href={`/user/${comment.quote.user.id}`}
                        className="text-sm text-foreground hover:text-primary"
                      >
                        {comment.quote.user.nickname ||
                          comment.quote.user.username ||
                          comment.quote.user.id}
                      </Link>
                    </>
                  ) : null}
                </div>
                {comment.createTime ? (
                  <time className="text-xs text-muted-foreground">
                    {prettyDate(comment.createTime, t)}
                  </time>
                ) : null}
              </div>
              <div>
                <CommentActions owner={currentUser?.id} onReply={()=>switchShowReply(comment)}>
                  {commentContent(comment, "small")}
                </CommentActions>
                {comment.voiceUrl && <VoiceBubble src={comment.voiceUrl}/>}
                <CommentImages images={comment.imageList} size="small" />
                {comment.quote ? (
                  <div className="my-2 min-w-0 border-l-[3px] border-indigo-400 bg-muted/40 py-1 pl-3 pr-2 text-sm text-muted-foreground">
                    <HtmlImagePreview
                      className="content my-1 line-clamp-3 text-xs text-muted-foreground"
                      html={comment.quote.content || ""}
                    />
                    {comment.quote.voiceUrl && <VoiceBubble src={comment.quote.voiceUrl}/>}
                    <CommentImages
                      images={comment.quote.imageList}
                      size="quote"
                    />
                  </div>
                ) : null}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  className={cn(
                    "flex items-center gap-1 text-xs text-muted-foreground select-none hover:text-primary",
                    comment.liked && "font-medium text-primary"
                  )}
                  onClick={() => void toggleLike(comment)}
                >
                  <ThumbsUp className="h-3 w-3" />
                  <span>
                    {comment.liked
                      ? t("component.comment.subList.liked")
                      : t("component.comment.subList.like")}
                  </span>
                  {comment.likeCount && comment.likeCount > 0 ? (
                    <span>{comment.likeCount}</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className={cn(
                    "flex items-center gap-1 text-xs text-muted-foreground select-none hover:text-primary",
                    replyQuoteId === comment.id && "font-medium text-primary"
                  )}
                  onClick={() => switchShowReply(comment)}
                >
                  <MessageCircle className="h-3 w-3" />
                  <span>
                    {replyQuoteId === comment.id
                      ? t("component.comment.subList.cancelReply")
                      : t("component.comment.subList.reply")}
                  </span>
                </button>
                {currentUser?.id === comment.user.id ||
                userHasPermission(
                  currentUser,
                  PERMISSIONS.DASHBOARD_COMMENT_DELETE
                ) ? (
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs text-muted-foreground select-none hover:text-destructive"
                    onClick={() => confirmDeleteReply(comment)}
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{t("component.comment.subList.delete")}</span>
                  </button>
                ) : null}
                <CommentTranslateButton comment={comment} owner={currentUser?.id} small/>
                {currentUser?.id !== comment.user.id ? (
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs text-muted-foreground select-none hover:text-destructive"
                    onClick={() => showReport(comment)}
                  >
                    <Flag className="h-3 w-3" />
                    <span>{t("component.comment.subList.report")}</span>
                  </button>
                ) : null}
              </div>
              {replyQuoteId === comment.id ? (
                <div className="mt-2.5">
                  <InlineReplyEditor
                    value={replyValue}
                    onChange={setReplyValue}
                    onSubmit={() => void submitReply()}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {replies.hasMore === true ? (
          <div className="my-2.5 ml-[30px]">
            <button
              type="button"
              className="flex items-center text-[13px] text-foreground hover:text-primary"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              <span>{replies.results?.length ? t("component.comment.subList.loadMore") : tr("查看{n}条回复",{n:replyCount})}</span>
              <ChevronRight className="h-[13px] w-[13px] rotate-90" />
            </button>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        state={confirmState}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null)
        }}
      />
      <UserReportDialog
        open={Boolean(reportComment)}
        dataId={reportComment?.id || 0}
        dataType="comment"
        onOpenChange={(open) => {
          if (!open) setReportComment(null)
        }}
      />
    </>
  )
}

function CommentItem({
  comment,
  acceptedCommentId,
  allowAcceptAnswer,
  entityType,
  entityId,
  onChanged,
  onDeleted,
}: {
  comment: Comment
  acceptedCommentId: number
  allowAcceptAnswer: boolean
  entityType: EntityType
  entityId: EntityId
  onChanged: (comment: Comment) => void
  onDeleted: (comment: Comment) => void
}) {
  const tr=usePortalText()
  const { t, currentUser, catchError, msgSignIn } = useCommentActions()
  const teacher = React.useContext(TeacherContext)
  const lesson = React.useContext(LessonContext)
  const [savingReview, setSavingReview] = React.useState(false)
  async function review() {
    setSavingReview(true)
    try {
      await apiFetch("/api/lesson/review?id=" + comment.id + "&done=" + (comment.reviewed ? "0":"1"), {method:"POST",headers:{"X-Direct":"1"}})
      onChanged({...comment, reviewed: !comment.reviewed})
    } catch (error) { catchError(error) } finally { setSavingReview(false) }
  }
  const canDeleteComment =
    currentUser?.id === comment.user.id ||
    userHasPermission(currentUser, PERMISSIONS.DASHBOARD_COMMENT_DELETE)
  const [replyCommentId, setReplyCommentId] = React.useState(0)
  const [replyValue, setReplyValue] = React.useState<ReplyValue>({
    content: "",
    imageList: [],
  })
  const [reportOpen, setReportOpen] = React.useState(false)
  const [confirmState, setConfirmState] =
    React.useState<ConfirmDialogState>(null)
  const isAccepted = acceptedCommentId === comment.id

  async function toggleLike() {
    try {
      if (comment.liked) {
        await apiFetch<null>("/api/like/unlike", {
          method: "POST",
          body: toFormData({ entityType: "comment", entityId: comment.id }),
        })
        onChanged({
          ...comment,
          liked: false,
          likeCount: Math.max(0, (comment.likeCount || 0) - 1),
        })
      } else {
        await apiFetch<null>("/api/like/like", {
          method: "POST",
          body: toFormData({ entityType: "comment", entityId: comment.id }),
        })
        onChanged({
          ...comment,
          liked: true,
          likeCount: (comment.likeCount || 0) + 1,
        })
      }
    } catch (error) {
      catchError(error)
    }
  }

  const selectReply = React.useContext(SelectReply)
  const filtered = React.useContext(AuthorOnly)
  function switchShowReply() {
    if (!currentUser) {
      msgSignIn()
      return
    }
    if (selectReply) {
      const nested = comment.entityType === "comment" && Number(comment.entityId) > 0
      return selectReply({parentId:nested ? Number(comment.entityId) : comment.id, recipient:comment, quoteId:nested ? comment.id : undefined})
    }
    if (replyCommentId === comment.id) {
      setReplyCommentId(0)
      setReplyValue({ content: "", imageList: [] })
    } else {
      setReplyCommentId(comment.id)
    }
  }

  async function submitReply(parent: Comment) {
    try {
      const ret = await apiFetch<Comment>("/api/comment/create", {
        method: "POST",
        body: toFormData({
          entityType: "comment",
          entityId: parent.id,
          content: replyValue.content.trim() || (replyValue.voice ? "语音回复" : replyValue.imageList.length ? "图片回复" : ""),
          voiceKey: replyValue.voice?.key || "",
          imageList: replyValue.imageList.length
            ? JSON.stringify(replyValue.imageList)
            : "",
        }),
      })
      setReplyCommentId(0)
      setReplyValue({ content: "", imageList: [] })
      onChanged(appendReply(parent, ret))
      toast.success(t("component.comment.list.publishSuccess"))
    } catch (error) {
      catchError(error)
    }
  }

  async function acceptAnswer() {
    try {
      await apiFetch<null>(`/api/topic/accept_answer/${entityId}`, {
        method: "POST",
        body: toFormData({ commentId: comment.id }),
      })
      toast.success(t("component.comment.list.acceptSuccess"))
      onChanged({ ...comment, accepted: true } as Comment)
    } catch (error) {
      catchError(error)
    }
  }

  async function unacceptAnswer() {
    try {
      await apiFetch<null>(`/api/topic/unaccept_answer/${entityId}`, {
        method: "POST",
      })
      toast.success(t("component.comment.list.unacceptSuccess"))
      onChanged({ ...comment, accepted: false } as Comment)
    } catch (error) {
      catchError(error)
    }
  }

  async function deleteComment() {
    try {
      await apiFetch<null>(`/api/comment/delete/${comment.id}`, {
        method: "POST",
      })
      toast.success(t("component.comment.deleteSuccess"))
      onDeleted(comment)
    } catch (error) {
      catchError(error)
    }
  }

  function confirmDeleteComment() {
    setConfirmState({
      description: t("component.comment.deleteConfirm"),
      confirmText: t("component.comment.list.delete"),
      onConfirm: () => {
        void deleteComment()
      },
    })
  }

  function showReport() {
    if (!currentUser) {
      msgSignIn()
      return
    }
    setReportOpen(true)
  }

  return (
    <>
      <div data-comment-id={comment.id}
        className={cn(
          "flex scroll-mt-20 py-3",
          isAccepted
            ? "mb-2 rounded-lg border border-primary/20 bg-primary/[0.06] p-3"
            : "border-b border-border last:border-b-0"
        )}
      >
        <div>
          <UserAvatar user={comment.user} size={34} />
        </div>
        <div className="ml-2 min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={`/user/${comment.user.id}`}
                className="truncate text-sm font-medium text-foreground hover:text-primary"
              >
                {comment.user.nickname ||
                  comment.user.username ||
                  comment.user.id}{comment.user.isTeacher && <TeacherBadge />}
              </Link>
              {isAccepted ? (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-primary">
                  {t("component.comment.list.acceptedAnswer")}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5">
              {comment.createTime ? (
                <time className="text-[13px] text-muted-foreground">
                  {prettyDate(comment.createTime, t)}
                </time>
              ) : null}
            </div>
          </div>
          <div>
            {teacher && (lesson || teacher === comment.user.id) && <div className="my-1 flex flex-wrap items-center gap-2 text-xs">
              {teacher === comment.user.id ? <strong className="text-teal-600">{tr("楼主")}</strong> :
                lesson && <span className={comment.reviewed ? "rounded-full bg-teal-100 px-2 py-1 text-teal-800" : "rounded-full bg-amber-50 px-2 py-1 text-amber-800"}>{comment.reviewed ? tr("已批改") : tr("待批改")}</span>}
              {lesson && teacher === currentUser?.id && teacher !== comment.user.id && <button type="button" disabled={savingReview} onClick={review}>{comment.reviewed ? tr("撤销批改") : tr("标为已批改")}</button>}
            </div>}
            <CommentActions owner={currentUser?.id} onReply={switchShowReply}>
              {commentContent(comment)}
            </CommentActions>
            {comment.voiceUrl && <VoiceBubble src={comment.voiceUrl}/>}
            <CommentImages images={comment.imageList} />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className={cn(
                "flex items-center gap-1 text-[13px] text-muted-foreground select-none hover:text-primary",
                comment.liked && "font-medium text-primary"
              )}
              onClick={() => void toggleLike()}
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              <span>
                {comment.liked
                  ? t("component.comment.list.liked")
                  : t("component.comment.list.like")}
              </span>
              {comment.likeCount && comment.likeCount > 0 ? (
                <span>{comment.likeCount}</span>
              ) : null}
            </button>
            <button
              type="button"
              className={cn(
                "flex items-center gap-1 text-[13px] text-muted-foreground select-none hover:text-primary",
                replyCommentId === comment.id && "font-medium text-primary"
              )}
              onClick={switchShowReply}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>
                {replyCommentId === comment.id
                  ? t("component.comment.list.cancelReply")
                  : t("component.comment.list.reply")}
              </span>
            </button>
            {allowAcceptAnswer && entityType === "topic" ? (
              <button
                type="button"
                className="flex items-center gap-1 text-[13px] text-muted-foreground select-none hover:text-primary"
                onClick={() =>
                  isAccepted ? void unacceptAnswer() : void acceptAnswer()
                }
              >
                <span>
                  {isAccepted
                    ? t("component.comment.list.unacceptAnswer")
                    : t("component.comment.list.acceptAnswer")}
                </span>
              </button>
            ) : null}
            {canDeleteComment ? (
              <button
                type="button"
                className="flex items-center gap-1 text-[13px] text-muted-foreground select-none hover:text-destructive"
                onClick={confirmDeleteComment}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("component.comment.list.delete")}</span>
              </button>
            ) : null}
            <CommentTranslateButton comment={comment} owner={currentUser?.id}/>
            {currentUser?.id !== comment.user.id ? (
              <button
                type="button"
                className="flex items-center gap-1 text-[13px] text-muted-foreground select-none hover:text-destructive"
                onClick={showReport}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{t("component.comment.list.report")}</span>
              </button>
            ) : null}
          </div>
          {replyCommentId === comment.id ? (
            <div className="mt-2.5">
              <InlineReplyEditor
                value={replyValue}
                onChange={setReplyValue}
                onSubmit={() => void submitReply(comment)}
              />
            </div>
          ) : null}
          {!filtered && (comment.replies?.results?.length || (comment.commentCount||0)>0) ? (
            <CommentSubList
              key={comment.id}
              commentId={comment.id}
              replyCount={comment.commentCount||0}
              data={comment.replies || {results:[],cursor:"",hasMore:true}}
              onReply={(reply) => onChanged(appendReply(comment, reply))}
            />
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        state={confirmState}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null)
        }}
      />
      <UserReportDialog
        open={reportOpen}
        dataId={comment.id}
        dataType="comment"
        onOpenChange={setReportOpen}
      />
    </>
  )
}

function appendReply(parent: Comment, reply: Comment): Comment {
  if (parent.replies?.results) {
    return {
      ...parent,
      commentCount:(parent.commentCount||0)+1,
      replies: {
        ...parent.replies,
        results: [...parent.replies.results, reply],
      },
    }
  }

  return {
    ...parent,
    commentCount:(parent.commentCount||0)+1,
    replies: {
      cursor: "",
      hasMore: (parent.commentCount||0)>0,
      results: [reply],
    },
  }
}

export function CommentSection({
  entityType,
  entityId,
  commentCount,
  title,
  acceptedCommentId = 0,
  allowAcceptAnswer = false,
  initialData,
  onCreated,
}: {
  entityType: EntityType
  entityId: EntityId
  commentCount?: number
  title?: string
  acceptedCommentId?: number
  allowAcceptAnswer?: boolean
  initialData?: PageData<Comment>
  onCreated?: (comment: Comment) => void
}) {
  const tr=usePortalText()
  const { t } = useI18n()
  const pathname = usePathname()
  const config = useAppConfig()
  const currentUser = useCurrentUser()
  const teacher = React.useContext(TeacherContext)
  const [target,setTarget] = React.useState<ReplyTarget>()
  const topicVoice = React.useContext(TopicVoiceContext)
  const [authorOnly,setAuthorOnly] = React.useState(false)
  const [filterError,setFilterError] = React.useState("")
  const [pageData, setPageData] = React.useState<PageData<Comment> & {firstUnread?:number}>(
    initialData || { cursor: "", hasMore: true, results: [] }
  )
  const [loading, setLoading] = React.useState(false)
  const [currentAcceptedCommentId, setCurrentAcceptedCommentId] =
    React.useState(acceptedCommentId || 0)

  React.useEffect(() => {
    if (initialData) {
      setAuthorOnly(false)
      setPageData(initialData)
    }
  }, [initialData])

  const unread = pageData.firstUnread
  React.useEffect(()=>{
    if(!unread) return
    const row=document.querySelector<HTMLElement>('#JComment [data-comment-id="'+unread+'"]')
    if(!row) return
    row.classList.add("bg-teal-500/10")
    const frame=requestAnimationFrame(()=>row.scrollIntoView({block:"center",behavior:"instant"}))
    return ()=>{cancelAnimationFrame(frame);row.classList.remove("bg-teal-500/10")}
  },[unread])

  const isNeedEmailVerify =
    Boolean(config?.createCommentEmailVerified) &&
    Boolean(currentUser) &&
    !currentUser?.emailVerified

  async function loadMore() {
    if (loading || !pageData.hasMore) {
      return
    }
    setLoading(true)
    try {
      const ret = await apiFetch<PageData<Comment>>("/api/comment/comments", {
        params: {
          entityType,
          entityId,
          authorOnly: authorOnly ? 1 : 0,
          cursor: pageData.cursor || "",
        },
      })
      setPageData((current) => ({
        ...current,
        cursor: ret.cursor,
        hasMore: ret.hasMore,
        results: topicVoice ? chronological([...current.results, ...ret.results]) : [...current.results, ...ret.results],
      }))
    } finally {
      setLoading(false)
    }
  }

  async function filterAuthor(next:boolean) {
    setLoading(true)
    setFilterError("")
    try {
      const ret = await apiFetch<PageData<Comment>>("/api/comment/comments", {params:{entityType,entityId,authorOnly:next ? 1 : 0}})
      setPageData({...ret,results:ret.results || []})
      setTarget(undefined)
      setAuthorOnly(next)
      if (!next) document.getElementById("JComment")?.scrollIntoView({block:"start"})
    } catch {setFilterError(tr("加载失败，请重试"))} finally {setLoading(false)}
  }

  function onCommentCreated(comment: Comment) {
    if (target && authorOnly) setTarget(active => active === target ? undefined : active)
    if (target && !authorOnly) {
      setPageData(current => ({...current, results: current.results.map(item =>
        item.id === target.parentId ? appendReply(item,comment) : item
      )}))
      setTarget(active => active === target ? undefined : active)
      onCreated?.(comment)
      return
    }
    if (authorOnly && comment.user.id !== teacher) { onCreated?.(comment); return }
    setPageData((current) => ({
      ...current,
      results: topicVoice ? chronological([...current.results, comment]) : [comment, ...(current.results || [])],
    }))
    onCreated?.(comment)
  }

  function updateComment(comment: Comment) {
    if ((comment as Comment & { accepted?: boolean }).accepted === true) {
      setCurrentAcceptedCommentId(comment.id)
    } else if (
      (comment as Comment & { accepted?: boolean }).accepted === false
    ) {
      setCurrentAcceptedCommentId(0)
    }

    setPageData((current) => ({
      ...current,
      results: current.results.map((item) =>
        item.id === comment.id
          ? ({ ...comment, accepted: undefined } as Comment)
          : item
      ),
    }))
  }

  function deleteComment(comment: Comment) {
    if (target?.parentId === comment.id) setTarget(undefined)
    if (currentAcceptedCommentId === comment.id) {
      setCurrentAcceptedCommentId(0)
    }
    setPageData((current) => ({
      ...current,
      results: current.results.filter((item) => item.id !== comment.id),
    }))
  }

  return (
    <section id="JComment" className="scroll-mt-16 flex flex-col rounded-lg bg-background p-3 md:p-4 max-md:rounded-none">
      <div className="flex text-base font-medium text-foreground">
        <span>{title || t("component.comment.title")}</span>
        {teacher && <button type="button" disabled={loading} aria-pressed={authorOnly} className="order-last ml-auto rounded-full bg-teal-50 px-3 py-1 text-xs text-teal-800" onClick={()=>void filterAuthor(!authorOnly)}>{authorOnly ? tr("全部跟帖") : tr("只看楼主")}</button>}
        {filterError && <span role="alert">{filterError}</span>}
        {commentCount && commentCount > 0 ? (
          <span>&nbsp;{commentCount}</span>
        ) : null}
      </div>

      {currentUser ? (
        isNeedEmailVerify ? (
          <div className="relative my-2.5 box-border overflow-hidden rounded-[3px] border border-border p-2.5">
            <div className="rounded-[3px] px-2.5 text-muted-foreground">
              {t("component.comment.emailVerifyPrompt")}
              <Link
                href="/user/profile/account"
                className="mx-2.5 text-foreground hover:text-primary"
              >
                {t("component.comment.accountSettingsLink")}
              </Link>
              {t("component.comment.emailVerifyAction")}
            </div>
          </div>
        ) : (
          <CommentInput
            target={target}
            cancel={() => setTarget(undefined)}
            entityType={entityType}
            entityId={entityId}
            onCreated={onCommentCreated}
          />
        )
      ) : (
        <Link
          href={buildSigninHref(pathname || "/")}
          className="my-3 flex cursor-pointer items-center gap-2 rounded-lg border border-primary/40 bg-primary/[0.1] px-3 py-3 transition-colors hover:bg-primary/[0.15]"
        >
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <LogIn className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">
              {t("component.comment.loginLink")}
            </p>
          </div>
        </Link>
      )}

      {unread && <div className="my-2 flex items-center justify-between gap-2 rounded-xl bg-teal-500/10 px-3 py-2 text-sm">
        <span>{tr("从第一条新回复开始")}</span>
        <button type="button" disabled={loading} className="shrink-0 font-medium text-primary" onClick={()=>void filterAuthor(false)}>{tr("查看全部")}</button>
      </div>}
      <AuthorOnly.Provider value={authorOnly}>
      <SelectReply.Provider value={topicVoice ? setTarget : null}>
      <div className="text-[15px]">
        {pageData.results?.length ? (
          pageData.results.map((comment) => (
            <CommentItem
              key={String(comment.id)+":"+String(unread||0)}
              comment={comment}
              acceptedCommentId={currentAcceptedCommentId}
              allowAcceptAnswer={allowAcceptAnswer}
              entityType={entityType}
              entityId={entityId}
              onChanged={updateComment}
              onDeleted={deleteComment}
            />
          ))
        ) : pageData.hasMore ? null : (
          <EmptyState title={t("common.noData")} className="min-h-36" />
        )}
        <LoadMoreButton
          loading={loading}
          hasMore={pageData.hasMore}
          labels={{
            loadMore: t("common.loadMore.loadMore"),
            noMore: t("common.loadMore.noMore"),
          }}
          onClick={() => void loadMore()}
        />
      </div>
      </SelectReply.Provider>
      </AuthorOnly.Provider>
    </section>
  )
}
