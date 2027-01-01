# syntax=docker/dockerfile:1.7

FROM node:24-bookworm AS speech-builder
WORKDIR /src/web
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates build-essential pkg-config && rm -rf /var/lib/apt/lists/*
# Bundle only the three core TinyASR packs. Devices request each language on demand.
RUN set -eu; base=https://raw.githubusercontent.com/dkaraush/tinyasr/caecfc07cc1ebc5cc13337642ae7641c56455a6d; \
    mkdir -p tinyasr/web tinyasr/models; \
    for file in LICENSE web/tinyasr.wasm models/silero_vad.onnx.gz models/zh.tzf.gz models/my.tzf.gz models/vi.tzf.gz; do \
      curl --retry 4 -fsSL "$base/$file" -o "tinyasr/$file"; \
    done; \
    echo "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7  tinyasr/web/tinyasr.wasm" | sha256sum -c -; \
    gzip -t tinyasr/models/*.gz
COPY web/scripts/build-shuotts.mjs scripts/build-shuotts.mjs
COPY web/licenses/shuotts-vocos-MIT.txt licenses/shuotts-vocos-MIT.txt
RUN node scripts/build-shuotts.mjs
COPY web/scripts/build-reader.mjs scripts/build-reader.mjs
COPY web/reader-books/ reader-books/
COPY web/learning-static/libretts.js web/learning-static/shuotts-worker.js learning-static/
RUN npm install --prefix /tmp/talkami-build-tools --no-audit --no-fund esbuild@0.25.12 && node scripts/build-reader.mjs

FROM node:24-alpine AS web-builder
WORKDIR /src/web

RUN corepack enable && corepack prepare pnpm@10.30.2 --activate
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml web/.npmrc ./
RUN pnpm install --frozen-lockfile

COPY web/ ./
COPY --from=speech-builder /src/web/tinyasr ./learning-static/tinyasr/caecfc07
COPY --from=speech-builder /src/web/learning-static/shuotts ./learning-static/shuotts
COPY --from=speech-builder /src/web/learning-static/reader ./learning-static/reader
RUN node scripts/build-learning.mjs \
	&& node --test scripts/learning-assets.test.mjs scripts/direct-events.test.mjs scripts/topic-feed-cache.test.mjs \
	&& pnpm build:ssr \
	&& cp -R build build-ssr \
	&& pnpm build:spa \
	&& cp -R build/spa build-spa \
	&& rm -rf build \
	&& mv build-ssr build \
	&& mv build-spa build/spa
RUN apk add --no-cache chromium && node scripts/test-pwa-chrome.mjs
RUN pnpm prune --prod

FROM golang:1.26-alpine AS server-builder
WORKDIR /src

RUN apk add --no-cache git
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
	go mod download

COPY . ./
COPY --from=web-builder /src/web/build/spa ./web/build/spa

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go test ./internal/handlers/api -run '^(TestVIPMembershipRole|TestTopicCursorPages|TestPartnerPresence|TestPartnerFiltersBeforePagination|TestDirectUploadBounds|TestDirectReadPages|TestDirectManage|TestDirectQueue|TestPresenceBatchPrivacy|TestPartnerCursor|TestPartnerLanguage|TestPartnerCountry|TestDirectPairStable|TestParseTranslation|TestValidAudioList|TestTeachingMedia|TestDirectStrangerLinks|TestDirectStrangerLimits|TestDirectRequestIdempotency)$' -count=1

ARG TARGETOS=linux
ARG TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod \
	--mount=type=cache,target=/root/.cache/go-build \
	CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
	go build -v -trimpath -ldflags="-s -w" -o /out/bbs-go ./main.go

FROM node:24-alpine AS app
WORKDIR /app

ENV NODE_ENV=production \
	PORT=3000 \
	BBSGO_ENV=prod \
	BBSGO_SERVER_URL=http://127.0.0.1:8082 \
	TZ=Asia/Shanghai

RUN apk add --no-cache ca-certificates tzdata wget \
	&& mkdir -p /app/data /app/logs /app/res/uploads /app/defaults

COPY --from=server-builder /out/bbs-go /app/bbs-go
COPY locales /app/locales
COPY res /app/res
COPY --from=web-builder /src/web/package.json /app/package.json
COPY --from=web-builder /src/web/node_modules /app/node_modules
COPY --from=web-builder /src/web/build /app/build
COPY --from=web-builder /src/web/scripts /app/scripts
COPY --from=web-builder /src/web/learning-static /app/learning-static
COPY docker/bbs-go-docker.yaml /app/defaults/bbs-go.yaml
COPY docker/entrypoint.sh /app/entrypoint.sh

RUN ln -s /app/data/bbs-go.yaml /app/bbs-go.yaml \
	&& chmod +x /app/entrypoint.sh

# Record the size of the installed runtime and its largest application directories.
RUN echo "Talkami runtime disk usage (KiB):" \
    && du -skx / \
    && du -sk /app \
    && du -sk /app/node_modules /app/build /app/learning-static /app/bbs-go \
    && du -sk /app/learning-static/tinyasr /app/learning-static/shuotts /app/learning-static/reader

EXPOSE 3000 8082
VOLUME ["/app/data", "/app/logs", "/app/res/uploads"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD wget -qO- http://127.0.0.1:3000/api/install/status >/dev/null \
	&& wget -qO- http://127.0.0.1:3000/talkami-portal-config.js | grep -q "TALKAMI_PORTAL=true" \
	|| exit 1

CMD ["/app/entrypoint.sh"]
