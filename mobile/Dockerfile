FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY scripts ./scripts
RUN npm install --legacy-peer-deps && npm install -g serve

COPY . .
RUN npx expo export --platform web

EXPOSE 3000
CMD ["sh", "-c", "serve dist -s -l ${PORT:-3000}"]
