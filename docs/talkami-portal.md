# Talkami portal preview

The matching HSK Worker feature branch provides the public "/#learn", "/#practice" and "/#me" pages. Existing BBSGo React routes serve classroom and messages under the same browser origin, with existing Go accounts and storage. The five-tab chrome is opt-in (the edge sets X-Talkami-Portal on forwarded requests); the header affects presentation only, never authorization.

The direct inbox pins the existing classroom/interaction notification entry above conversation rows and provides the partner directory at top right. Existing chat, SSE, cursor paging, recording and translation remain intact.

Stranger protection is enforced by the Go send transaction: 3 messages until the recipient responds; at most 10 new peer contacts per rolling 24 hours; opt-out, blocking and link restrictions. Sender row locking and stable pair locks serialize concurrent sends. The existing relationship model does not prove teacher–student enrollment, so the safe protection applies to teachers too until a verified enrollment relation exists. Historical reciprocal conversations continue without a new quota.

This is a same-origin integration, not a rewrite of every HSK component into React 19. The existing learning cache and assets remain in Cloudflare. No VPS/VPN changes are necessary for code review; live deployment requires explicit configuration and end-to-end testing.