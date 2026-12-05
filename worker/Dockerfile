FROM node:24-trixie@sha256:770709aad57b8fdddbad76e76ce88139b9f8411eff7339bb0d923558498550b4
ARG ORCA_DEB_VERSION
COPY orca.deb /tmp/orca.deb
RUN test "$(dpkg-deb -f /tmp/orca.deb Version)" = "$ORCA_DEB_VERSION" \
    && apt-get update \
    && apt-get install -y --no-install-recommends /tmp/orca.deb \
        ca-certificates curl gh git glab jq openssh-client tini \
    && rm -rf /var/lib/apt/lists/* /tmp/orca.deb
RUN npm install -g pnpm@10.34.9 @anthropic-ai/claude-code@2.1.332 @openai/codex@0.172.0 \
    && npm cache clean --force
COPY orcad-template/ /opt/Orca/resources/orcad-template/
ENV HOME=/var/lib/orca \
    ORCA_USER_DATA_PATH=/var/lib/orca/user-data \
    ORCA_SERVE_RUNTIME=orcad \
    DISABLE_AUTOUPDATER=1 \
    DISABLE_TELEMETRY=1 \
    DISABLE_ERROR_REPORTING=1
RUN install -d -o node -g node /var/lib/orca /var/lib/orca/workspaces
USER node
WORKDIR /var/lib/orca
RUN node --version && pnpm --version && gh --version && glab --version \
    && claude --version && codex --version && orca-ide --version
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/bin/orca-ide"]
CMD ["serve", "--bind", "0.0.0.0", "--port", "6768", "--project-root", "/var/lib/orca/workspaces"]
