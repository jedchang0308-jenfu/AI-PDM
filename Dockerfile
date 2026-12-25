ARG NODE_IMAGE=node:24.17.0-bookworm-slim@sha256:862263c612aa437e3037674b85419622a9d93bff80aa1eee5398dfe686375532
ARG RUNTIME_NODE_IMAGE=gcr.io/distroless/nodejs24-debian13:nonroot-amd64@sha256:6bbd086c34ff57d3ab3cfa860cec7da9f92da7ace05129aee319f34d217e3a1d
ARG RUNTIME_SANITIZER_IMAGE=ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
ARG SOURCE_REVISION=unknown
ARG SOURCE_TREE=unknown
ARG SOURCE_CREATED_AT=1970-01-01T00:00:00Z
ARG SOURCE_VERSION=unversioned
ARG SOURCE_STATE=unknown
ARG DEV125_INSTALLER_REQUIRED=false

FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY tools/vendor/jenfu-ui-1.0.0.tgz ./tools/vendor/jenfu-ui-1.0.0.tgz
RUN npm ci

FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    PDM_DB_PROVIDER=sqlite \
    PDM_DATA_DIR=/tmp/ai-pdm-build-data
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM ${NODE_IMAGE} AS migration-runner
ARG SOURCE_REVISION
ARG SOURCE_TREE
ARG SOURCE_CREATED_AT
ARG SOURCE_VERSION
ARG SOURCE_STATE
ARG MIGRATION_PACKAGE_TARGET=staging
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PDM_DB_PROVIDER=cloud_sql_postgres \
    PDM_MIGRATION_PACKAGE_TARGET=${MIGRATION_PACKAGE_TARGET} \
    PDM_SOURCE_REVISION=${SOURCE_REVISION}
RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs
LABEL org.opencontainers.image.title="AI PDM migration runner" \
      org.opencontainers.image.source="https://github.com/jedchang0308-jenfu/AI-PDM" \
      org.opencontainers.image.revision="${SOURCE_REVISION}" \
      org.opencontainers.image.created="${SOURCE_CREATED_AT}" \
      org.opencontainers.image.version="${SOURCE_VERSION}" \
      com.jenfu.ai-pdm.source-tree="${SOURCE_TREE}" \
      com.jenfu.ai-pdm.source-state="${SOURCE_STATE}"
COPY --from=dependencies /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs package.json package-lock.json ./
COPY --chown=nextjs:nodejs scripts ./scripts
COPY --chown=nextjs:nodejs db ./db
COPY --chown=nextjs:nodejs config ./config
COPY --chown=nextjs:nodejs infra ./infra
COPY --chown=nextjs:nodejs src/lib ./src/lib
RUN if [ "$MIGRATION_PACKAGE_TARGET" = "production" ]; then npm run dev-032:cloudsql-migration-package; else npm run dev-046:cloudsql-migration-package; fi
USER nextjs
CMD ["node", "scripts/run-dev-046-cloudsql-migrations.mjs", "--dry-run"]

FROM ${RUNTIME_NODE_IMAGE} AS runtime-base

FROM ${RUNTIME_SANITIZER_IMAGE} AS runtime-sanitizer
# Keep Node standalone. Build an allowlisted Noble runtime with its real package inventory.
COPY --from=runtime-base /nodejs/bin/node /rootfs/nodejs/bin/node
COPY --from=runtime-base /etc/ssl/certs/ca-certificates.crt /rootfs/etc/ssl/certs/ca-certificates.crt
COPY --from=runtime-base /usr/share/zoneinfo /rootfs/usr/share/zoneinfo
ADD https://security.ubuntu.com/ubuntu/pool/main/g/glibc/libc6_2.39-0ubuntu8.14_amd64.deb /tmp/libc6_2.39-0ubuntu8.14_amd64.deb
RUN set -eu; cd /tmp; \
    echo 'd8a19cfaa7f524f8027ba84763c984c2ca1667cc73f22c8bf9b9f8160e1019b6  libc6_2.39-0ubuntu8.14_amd64.deb' | sha256sum -c -; \
    dpkg-deb -x libc6_2.39-0ubuntu8.14_amd64.deb /tmp/patched; \
    dir=/usr/lib/x86_64-linux-gnu; \
    mkdir -p /rootfs$dir /rootfs/lib64 /rootfs/var/lib/dpkg /rootfs/tmp; \
    chmod 1777 /rootfs/tmp; ln -s usr/lib /rootfs/lib; \
    for lib in ld-linux-x86-64.so.2 libc.so.6 libm.so.6 libdl.so.2 libpthread.so.0 librt.so.1 libresolv.so.2 libnss_dns.so.2 libnss_files.so.2; do cp -L /tmp/patched$dir/$lib /rootfs$dir/; done; \
    ln -s $dir/ld-linux-x86-64.so.2 /rootfs/lib64/ld-linux-x86-64.so.2; \
    cp -L $dir/libgcc_s.so.1 $dir/libstdc++.so.6 /rootfs$dir/; \
    cp -L /etc/os-release /etc/nsswitch.conf /rootfs/etc/; \
    echo 'nonroot:x:65532:65532:nonroot:/tmp:/sbin/nologin' > /rootfs/etc/passwd; \
    echo 'nonroot:x:65532:' > /rootfs/etc/group; \
    { dpkg-query -s libgcc-s1 libstdc++6; echo; dpkg-deb -f libc6_2.39-0ubuntu8.14_amd64.deb | sed '1a Status: install ok installed'; } > /rootfs/var/lib/dpkg/status; \
    test ! -e /rootfs/usr/lib/x86_64-linux-gnu/libssl.so.3; \
    test ! -e /rootfs/usr/lib/x86_64-linux-gnu/libcrypto.so.3; \
    test ! -e /rootfs/usr/lib/x86_64-linux-gnu/libz.so.1

COPY --from=runtime-base /var/lib/dpkg/status.d/ca-certificates /rootfs/var/lib/dpkg/status.d/ca-certificates
COPY --from=runtime-base /var/lib/dpkg/status.d/tzdata /rootfs/var/lib/dpkg/status.d/tzdata
COPY --from=runtime-base /var/lib/dpkg/status.d/tzdata-legacy /rootfs/var/lib/dpkg/status.d/tzdata-legacy

FROM scratch AS runtime-smoke
COPY --from=runtime-sanitizer /rootfs /
COPY scripts/dev015-runtime-security-smoke.mjs /runtime-smoke.mjs
USER 65532:65532
RUN ["/nodejs/bin/node", "/runtime-smoke.mjs"]

FROM scratch AS runner
COPY --from=runtime-sanitizer /rootfs /
ARG SOURCE_REVISION
ARG SOURCE_TREE
ARG SOURCE_CREATED_AT
ARG SOURCE_VERSION
ARG SOURCE_STATE
ARG DEV125_INSTALLER_REQUIRED
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080 \
    PDM_DATA_DIR=/tmp/ai-pdm/data \
    PDM_REPOSITORY_DIR=/tmp/ai-pdm/repository \
    PDM_SOURCE_REVISION=${SOURCE_REVISION} \
    PDM_WINDOWS_INSTALLER_REQUIRED=${DEV125_INSTALLER_REQUIRED}
LABEL org.opencontainers.image.title="AI PDM" \
      org.opencontainers.image.source="https://github.com/jedchang0308-jenfu/AI-PDM" \
      org.opencontainers.image.revision="${SOURCE_REVISION}" \
      org.opencontainers.image.created="${SOURCE_CREATED_AT}" \
      org.opencontainers.image.version="${SOURCE_VERSION}" \
      com.jenfu.ai-pdm.source-tree="${SOURCE_TREE}" \
      com.jenfu.ai-pdm.source-state="${SOURCE_STATE}"
COPY --from=builder --chown=65532:65532 /app/.next/standalone ./
COPY --from=builder --chown=65532:65532 /app/.next/static ./.next/static
COPY --from=builder --chown=65532:65532 /app/public ./public
COPY --from=builder --chown=65532:65532 /app/worker-downloads ./worker-downloads
COPY --from=builder --chown=65532:65532 /app/.ai-doc/reference/pdm-management-policy-draft.md ./.ai-doc/reference/pdm-management-policy-draft.md
RUN ["/nodejs/bin/node", "-e", "const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');const d='/app/worker-downloads/windows-service',p=path.join(d,'manifest.json'),required=process.env.PDM_WINDOWS_INSTALLER_REQUIRED==='true';if(!fs.existsSync(p)){if(required)throw Error('DEV125_INSTALLER_MANIFEST_MISSING');process.exit(0)}const m=JSON.parse(fs.readFileSync(p,'utf8')),keys=['contractVersion','fileName','protocolVersion','sha256','size','sourceRevision','version'];if(JSON.stringify(Object.keys(m).sort())!==JSON.stringify(keys)||m.contractVersion!=='ai-pdm.windows-service-installer.v1'||m.sourceRevision!==process.env.PDM_SOURCE_REVISION||m.protocolVersion!==1||!/^AI-PDM-Windows-Setup-[0-9A-Za-z._-]{1,40}\\.exe$/.test(m.fileName)||!Number.isSafeInteger(m.size)||!/^[a-f0-9]{64}$/.test(m.sha256))throw Error('DEV125_INSTALLER_MANIFEST_INVALID');const entries=fs.readdirSync(d).sort(),allowed=new Set(['.gitkeep','manifest.json',m.fileName]);if(entries.some(v=>!allowed.has(v)))throw Error('DEV125_INSTALLER_DIRECTORY_INVALID');const b=fs.readFileSync(path.join(d,m.fileName));if(b.length!==m.size||crypto.createHash('sha256').update(b).digest('hex')!==m.sha256)throw Error('DEV125_INSTALLER_DIGEST_INVALID')"]
USER 65532:65532
EXPOSE 8080
COPY --from=runtime-smoke /runtime-smoke.mjs /runtime-smoke.mjs
RUN ["/nodejs/bin/node", "/runtime-smoke.mjs", "--app"]
ENTRYPOINT ["/nodejs/bin/node"]
CMD ["server.js"]
