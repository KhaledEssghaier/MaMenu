# Image du backend, à construire depuis la racine du dépôt :
#   docker build -f apps/api/Dockerfile -t mamenu-api .
# Pas nécessaire pour Render ; utile pour un futur passage en microservices.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include=dev --ignore-scripts
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build:api && npm prune --omit=dev --workspace @mamenu/api --include-workspace-root=false

FROM node:22-alpine
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/packages/shared/package.json packages/shared/
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
