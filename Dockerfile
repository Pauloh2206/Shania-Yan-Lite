FROM node:20-bookworm-slim

ENV NODE_ENV=production \
    PORT=10000 \
    TMPDIR=/tmp \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        ffmpeg \
        python3 \
        python3-pip \
    && python3 -m pip install \
        --no-cache-dir \
        --break-system-packages \
        --upgrade yt-dlp \
    && yt-dlp --version \
    && ffmpeg -version | head -n 1 \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./

RUN npm ci --omit=dev \
    && npm cache clean --force

COPY . .

EXPOSE 10000

CMD ["npm", "start"]
