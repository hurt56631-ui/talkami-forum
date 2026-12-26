import { HtmlImagePreview, PreviewableImage } from "@/components/common/image-preview"
import type { Topic } from "@/lib/api/types"

export function TopicContent({ topic }: { topic: Topic }) {
  const content = topic.content || topic.summary || ""

  if (!content && !topic.imageList?.length) {
    return null
  }

  const imageCount = topic.imageList?.length || 0
  const previewSrcList = (topic.imageList || []).map((image) => image.url || image.preview || "")

  return (
    <div className="mx-4 mb-4 break-words pt-0 text-[15px] text-foreground">
      {content ? (
        <HtmlImagePreview
          html={content}
          className={`bbs-content line-numbers wrap-break-word text-base leading-6 antialiased [&_h2]:scroll-mt-20 [&_h3]:scroll-mt-20 [&_h4]:scroll-mt-20 [&_img]:cursor-zoom-in [&_img]:max-w-full ${
            topic.type === 1 ? "whitespace-pre-line" : ""
          }`}
        />
      ) : null}
      {topic.imageList?.length ? (
        <ul className={`mt-3 grid list-none gap-1.5 p-0 ${imageCount===1?"grid-cols-1":imageCount===2?"grid-cols-2":"grid-cols-3"}`}>
          {topic.imageList.map((image, index) => (
            <li key={`${image.preview || image.url || index}`} className="min-w-0 cursor-pointer overflow-hidden rounded-lg p-0">
              <PreviewableImage
                src={image.preview || image.url || ""}
                previewSrcList={previewSrcList}
                initialIndex={index}
                alt=""
                className={`m-0 block cursor-zoom-in overflow-hidden rounded object-cover p-0 transition-all duration-500 ease-out hover:scale-[1.04] ${
                  imageCount <= 1 ? "h-auto w-full max-h-[520px] object-contain" : "aspect-square w-full"
                }`}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
