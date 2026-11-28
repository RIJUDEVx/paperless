# The AI emulator (vercel-labs `emulate`) standing in for the Anthropic API (D1, D11).
# Compose and the integration tests both build this image.
FROM node:24-slim
RUN npm install -g emulate@0.15.0
WORKDIR /app
COPY emulate.config.yaml /app/emulate.config.yaml
ENV EMULATE_BASE_URL=http://127.0.0.1:4014
EXPOSE 4014
# The AI service only answers on loopback names, IP addresses and its base URL's host,
# so compose sets EMULATE_BASE_URL to the service name.
CMD ["sh", "-c", "exec emulate start --service ai --port 4014 --host 0.0.0.0 --base-url \"$EMULATE_BASE_URL\" --seed /app/emulate.config.yaml"]
