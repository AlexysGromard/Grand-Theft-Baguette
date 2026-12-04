# Image du serveur de jeu. Construite depuis la racine du dépôt (voir docker-compose.yml) : le serveur
# réutilise des modules purs de src/ (protocole, dimensions de la carte).
FROM node:24-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=2567

WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY src/ /app/src/
COPY server/*.js ./

# l'utilisateur « node » de l'image : jamais root dans le conteneur
USER node
EXPOSE 2567
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "require('net').connect(2567,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"
CMD ["node", "index.js"]
