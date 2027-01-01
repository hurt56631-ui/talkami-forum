import { HtmlImagePreview, PreviewableImage } from "@/components/common/image-preview"
import type { Topic } from "@/lib/api/types"

export function TopicContent({ topic }: { topic: Topic }) {
  const content = topic.content || topic.summary || ""

  if (!content && !topic.imageList?.length) {
    return null
  }

  const previewSrcList = (topic.imageList || []).map((image) => image.url || image.preview || "")

  return (
    <div className="mx-4 mb-4 break-words pt-0 text-[15px] text-foreground">
      {content ? (
        <HtmlImagePreview
          html={content}
          className={`bbs-content line-numbers wrap-break-word text-base leading-6 antialiased [&_h2]:scroll-mt-20 [&_h3]:scroll-mt-20 [&_h4]:scroll-mt-20 [&_img]:cursor-zoom-in [&_img]:max-w-full [&_p>img:only-child]:!-mx-4 [&_p>img:only-child]:!w-[calc(100%+2rem)] [&_p>img:only-child]:!max-w-none [&_p>img:only-child]:!h-auto ${
            topic.type === 1 ? "whitespace-pre-line" : ""
          }`}
        />
      ) : null}
      {topic.imageList?.length ? (
        <ul className="-mx-4 mt-3 grid list-none gap-2 p-0">
          {topic.imageList.map((image, index) => (
            <li key={`${image.url || image.preview || index}`} className="min-w-0 cursor-pointer overflow-hidden p-0">
              <PreviewableImage
                src={image.url || image.preview || ""}
                previewSrcList={previewSrcList}
                initialIndex={index}
                alt=""
                loading={index===0?"eager":"lazy"}
                decoding="async"
                className="m-0 block h-auto w-full p-0 hover:scale-100"
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
