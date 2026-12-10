FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY cli/package.json cli/package.json
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

FROM node:24-slim AS dependencies
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY cli/package.json cli/package.json
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM --platform=$BUILDPLATFORM node:24-slim AS host-clis
ARG TARGETARCH
ARG GH_VERSION=2.106.1
ARG GLAB_VERSION=1.138.0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
WORKDIR /download
RUN set -eu; \
    archive="gh_${GH_VERSION}_linux_${TARGETARCH}"; \
    release="https://github.com/cli/cli/releases/download/v${GH_VERSION}"; \
    curl -fsSL --retry 3 -O "${release}/${archive}.tar.gz"; \
    curl -fsSL --retry 3 -o gh_checksums.txt "${release}/gh_${GH_VERSION}_checksums.txt"; \
    grep "  ${archive}\.tar\.gz\$" gh_checksums.txt | sha256sum -c -; \
    tar -xzf "${archive}.tar.gz"; \
    install -D -m 0755 "${archive}/bin/gh" /out/gh
RUN set -eu; \
    archive="glab_${GLAB_VERSION}_linux_${TARGETARCH}"; \
    release="https://gitlab.com/gitlab-org/cli/-/releases/v${GLAB_VERSION}/downloads"; \
    curl -fsSL --retry 3 -O "${release}/${archive}.tar.gz"; \
    curl -fsSL --retry 3 -o glab_checksums.txt "${release}/checksums.txt"; \
    grep "  ${archive}\.tar\.gz\$" glab_checksums.txt | sha256sum -c -; \
    mkdir glab; \
    tar -xzf "${archive}.tar.gz" -C glab; \
    install -D -m 0755 glab/bin/glab /out/glab

FROM node:24-slim AS dev
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
COPY --from=host-clis /out/ /usr/local/bin/
RUN corepack enable \
    && printf '#!/bin/sh\nexec node /app/scripts/docker-dev/main.ts pnpm "$@"\n' > /usr/local/sbin/pnpm \
    && chmod 0755 /usr/local/sbin/pnpm \
    && mkdir -p /home/dev
ENV HOME=/home/dev \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
CMD ["node", "scripts/docker-dev/main.ts", "start"]

FROM node:24-slim
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/CGSeb/factorydeck" \
      org.opencontainers.image.title="FactoryDeck" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="MIT"
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=host-clis /out/ /usr/local/bin/
WORKDIR /app
COPY --from=dependencies /app/node_modules node_modules
COPY package.json ./
COPY src src
COPY drizzle drizzle
COPY --from=build /app/dist/ui dist/ui
ENV NODE_ENV=production
ENV FACTORYDECK_HOST=0.0.0.0
EXPOSE 4317
USER node
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --start-interval=2s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.FACTORYDECK_PORT || 4317) + '/api/auth/state')"]
CMD ["node", "src/server/main.ts"]
