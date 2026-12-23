# Browser and fonts the screenshot baselines are made with, locally and in CI (scripts/ui-tests.sh)
FROM node:24-bookworm-slim
ARG PLAYWRIGHT_VERSION
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# UI (Liberation Sans for Arial), terminal, Korean, emoji
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-dejavu-core fonts-liberation fonts-wqy-zenhei fonts-noto-color-emoji \
  && npx --yes "playwright@$PLAYWRIGHT_VERSION" install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/* /root/.npm
