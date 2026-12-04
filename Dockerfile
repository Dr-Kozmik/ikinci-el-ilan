FROM public.ecr.aws/docker/library/golang:1.25.10-alpine3.23@sha256:8d22e29d960bc50cd025d93d5b7c7d220b1ee9aa7a239b3c8f55a57e987e8d45 AS minio-build
ENV GOTOOLCHAIN=local CGO_ENABLED=0
# The Go proxy version resolves to the MinIO CE RELEASE.2025-10-15T17-29-55Z commit.
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go mod download github.com/minio/minio@v0.0.0-20251015172955-9e49d5e7a648 && \
    cd /go/pkg/mod/github.com/minio/minio@v0.0.0-20251015172955-9e49d5e7a648 && \
    go build -mod=readonly -trimpath -ldflags="-s -w \
      -X github.com/minio/minio/cmd.Version=2025-10-15T17:29:55Z \
      -X github.com/minio/minio/cmd.ReleaseTag=RELEASE.2025-10-15T17-29-55Z \
      -X github.com/minio/minio/cmd.CommitID=9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a \
      -X github.com/minio/minio/cmd.ShortCommitID=9e49d5e7a648 \
      -X github.com/minio/minio/cmd.CopyrightYear=2025" -o /out/minio . && \
    cp LICENSE /out/LICENSE

FROM alpine:3.23.4@sha256:5b10f432ef3da1b8d4c7eb6c487f2f5a8f096bc91145e68878dd4a5019afde11 AS minio
RUN addgroup -S -g 10001 minio && adduser -S -D -u 10001 -G minio minio && \
    mkdir /data && chown minio:minio /data
COPY --from=minio-build /out/minio /usr/local/bin/minio
COPY --from=minio-build /out/LICENSE /usr/share/licenses/minio/LICENSE
USER minio
ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]

FROM node:24.22.0-bookworm-slim@sha256:91acba91b842bec0bf7ea6f5e09c644c7ccad72c4996ed9616d861d1c7cd60d4 AS node-base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM node-base AS app-build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && \
    rm -rf /var/lib/apt/lists/* && npm install --global pnpm@10.32.1
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY . .
RUN mkdir -p public && pnpm build

FROM node-base AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=app-build --chown=node:node /app/public ./public
COPY --from=app-build --chown=node:node /app/.next/standalone ./
COPY --from=app-build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
