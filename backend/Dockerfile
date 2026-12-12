# Debian instead of Alpine: the PO token provider depends on the native "canvas"
# module, which only ships prebuilt binaries for glibc
FROM node:20-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-pip git ca-certificates curl unzip \
  && rm -rf /var/lib/apt/lists/*

# Deno: JS runtime yt-dlp needs to solve the "n" signature challenge (EJS)
RUN curl -fsSL https://deno.land/install.sh | sh
ENV PATH="/root/.deno/bin:${PATH}"

# Bump the date below to force a fresh yt-dlp install (busts Docker layer cache)
ENV YTDLP_REFRESH=2026-12-12
# curl_cffi impersonates a real browser's TLS fingerprint, which TikTok's
# anti-bot check on datacenter IPs requires. Pin it to 0.13.0: the "curl-cffi"
# extras range also allows 0.15.x, which is newer but fails TikTok's challenge
# in testing — 0.13.0 is the version confirmed working end-to-end.
RUN pip3 install -U "yt-dlp[default,curl-cffi]" bgutil-ytdlp-pot-provider --break-system-packages \
  && pip3 install "curl_cffi==0.13.0" --break-system-packages

# PO token provider server — required for YouTube downloads from datacenter IPs
RUN git clone --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/pot \
  && cd /opt/pot/server \
  && npm install \
  && npx tsc

WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .

EXPOSE 4000
# start the PO token provider (port 4416, auto-detected by the yt-dlp plugin) in a loop so a crash
# restarts it instead of silently breaking YouTube downloads until the next deploy, then the app
CMD ["sh", "-c", "(while true; do node /opt/pot/server/build/main.js; echo \"pot provider exited, restarting\"; sleep 3; done) & exec node server.js"]
