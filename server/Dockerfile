# Image du serveur de jeu. Construite depuis la racine du dépôt (voir docker-compose.yml) : le serveur
# réutilise des modules purs de src/ (protocole, dimensions de la carte).
FROM node:24-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=2567 \
    DATA_DIR=/data

WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# --ignore-scripts : aucun script d'installation de dépendance n'est exécuté (le seul, msgpackr-extract,
# n'est qu'une accélération facultative)
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

COPY src/ /app/src/
COPY server/*.js ./

# comptes des joueurs (SQLite) : un volume Docker, à l'utilisateur node pour qu'il puisse y écrire
RUN mkdir -p /data && chown node:node /data
VOLUME /data

# l'utilisateur « node » de l'image : jamais root dans le conteneur
USER node
EXPOSE 2567
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:2567/__healthcheck').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "index.js"]
