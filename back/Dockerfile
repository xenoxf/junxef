FROM node:24-alpine
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @junxef/shared build && pnpm --filter @junxef/back build
ENV PORT=3001
EXPOSE 3001
CMD ["node", "back/dist/main.js"]
