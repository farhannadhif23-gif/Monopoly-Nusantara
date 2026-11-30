FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/server/package.json ./apps/server/
RUN npm install --workspaces --include-workspace-root
COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/server ./apps/server
RUN npm run build -w packages/shared && npm run build -w apps/server
EXPOSE 3001
ENV PORT=3001
CMD ["node", "apps/server/dist/index.js"]
