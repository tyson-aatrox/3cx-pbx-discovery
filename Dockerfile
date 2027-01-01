FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY public ./public
COPY src ./src
COPY vite.config.js ./
RUN npm run build:ui

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4302 APP_VERSION=0.1.0-preview1
COPY package.json server.js ./
COPY --from=build /app/public ./public
USER node
EXPOSE 4302
CMD ["node", "server.js"]
