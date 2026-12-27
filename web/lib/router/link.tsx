import type * as React from "react"
import { Link as RouterLink } from "react-router-dom"

type LinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string
  prefetch?: boolean
}

export default function Link({ href, prefetch: _prefetch, ...props }: LinkProps) {
  if (/^(https?:)?\/\//.test(href) || href.startsWith("mailto:")) {
    return <a href={href} {...props} />
  }

  // The learning home may be served by the edge rather than this React Router bundle.
  return <RouterLink to={href} reloadDocument={href === "/" || href.startsWith("/#")} {...props} />
}
