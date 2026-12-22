# Image légère : Node.js sur Alpine (~50 Mo)
FROM node:20-alpine
WORKDIR /app
COPY server.js .
# La version est injectée au build par la CI (sinon "v1")
ARG APP_VERSION=v1
ENV APP_VERSION=${APP_VERSION}
EXPOSE 3000
USER node
CMD ["node", "server.js"]
