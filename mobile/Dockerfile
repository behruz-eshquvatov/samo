FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY scripts ./scripts
RUN npm ci

COPY . .
RUN npx expo export --platform web

EXPOSE 3000
CMD ["sh", "-c", "npx serve dist -s -l ${PORT:-3000}"]
