import { usePortalText } from "@/lib/i18n/provider"

export function TeacherBadge() {
  const tr = usePortalText()
  return <span className="ml-1 inline-block rounded-md bg-teal-500/10 px-1.5 text-xs leading-5 text-teal-700 dark:text-teal-300">{tr("老师")}</span>
}
