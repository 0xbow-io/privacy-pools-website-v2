# linux/amd64 image manifests, not mutable tags. Keep both builds on /src.
FROM oven/bun:1.4.5@sha256:7c8e62d7fb0b0b5178cc4396ed24f026591ddbff6ce654ff1022acf195bb581b AS bun
FROM ipfs/kubo:v0.43.1@sha256:97ece99cfccea95613ab3634f761d0200e9e8b1f49294b5428e19b5b9056759d AS kubo
FROM node:22.23.5-bookworm-slim@sha256:d20a7b8b4184bf74fe77499b5460a3d69e582bc733d50287e40c3fe791764851
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=kubo /usr/local/bin/ipfs /usr/local/bin/ipfs
WORKDIR /src
