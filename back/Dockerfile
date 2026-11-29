# Imagen fijada por digest (node 24.13.0-alpine, verificado 2026-11-29).
FROM node:24.13.0-alpine@sha256:cd6fb7efa6490f039f3471a189214d5f548c11df1ff9e5b181aa49e22c14383e AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @junxef/shared build \
 && pnpm --filter @junxef/back build

# Etapa de ejecución: sin compilador, sin root y con healthcheck real.
FROM node:24.13.0-alpine@sha256:cd6fb7efa6490f039f3471a189214d5f548c11df1ff9e5b181aa49e22c14383e AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    HOME=/home/node
WORKDIR /app
COPY --from=build /app /app
# Los enlaces simbólicos de pnpm y la caché de modelos deben ser escribibles
# por el usuario no privilegiado.
RUN chown -R node:node /app /home/node && mkdir -p /home/node/.cache && chown -R node:node /home/node
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3001/api/v1/health"]
CMD ["node", "back/dist/main.js"]
