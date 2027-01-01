import Partners from "./partners"
import { requireUser, requireUserClient } from "../route-helpers/auth"

export async function loader(args:{request:Request}) {await requireUser(args);return null}
export async function clientLoader(args:{request:Request}) {await requireUserClient(args);return null}
export const meta=()=>[{title:"个人资料 · Talkami"},{name:"robots",content:"noindex,nofollow"}]
export default Partners
