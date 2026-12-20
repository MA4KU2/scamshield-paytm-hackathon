# syntax=docker/dockerfile:1

# ── Stage 1: Build Frontend PWA ────────────────────────────────────────────────
FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ARG VITE_API_URL=
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ── Stage 2: Build Pure Rust Backend ───────────────────────────────────────────
FROM rust:1-bookworm AS backend-builder
WORKDIR /app/backend

COPY backend/Cargo.toml backend/Cargo.lock ./

# Pre-build dependencies for faster incremental rebuilds
RUN mkdir -p src/bin \
    && echo "pub fn _stub() {}" > src/lib.rs \
    && echo "fn main() {}" > src/main.rs \
    && echo "fn main() {}" > src/bin/seed_db.rs \
    && echo "fn main() {}" > src/bin/warm_demo_cache.rs \
    && echo "fn main() {}" > src/bin/check_llm.rs \
    && echo "fn main() {}" > src/bin/eval_text_classifier.rs \
    && echo "fn main() {}" > src/bin/train_ml.rs \
    && cargo build --release --bin scamshield-server --bin seed_db \
    && rm -rf src

COPY backend/src ./src
RUN touch src/lib.rs src/main.rs src/bin/seed_db.rs \
    && cargo build --release --bin scamshield-server --bin seed_db

# ── Stage 3: Minimal Production Runtime ────────────────────────────────────────
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --uid 10001 scamshield

WORKDIR /app/backend

COPY --from=backend-builder /app/backend/target/release/scamshield-server /usr/local/bin/scamshield-server
COPY --from=backend-builder /app/backend/target/release/seed_db /usr/local/bin/seed_db

COPY backend/ml/artifacts ./ml/artifacts
COPY backend/cache ./cache
COPY backend/static ./static
COPY backend/.env.example ./.env.example
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

RUN mkdir -p /app/backend/data \
    && chown -R scamshield:scamshield /app

USER scamshield

ENV HOST=0.0.0.0 \
    PORT=8000 \
    RUST_LOG=info \
    BACKEND_DIR=/app/backend \
    FRONTEND_DIST=/app/frontend/dist \
    DEMO_MODE=true \
    DB_PATH=/app/backend/data/scamshield.db \
    CACHE_DIR=/app/backend/cache \
    ARTIFACTS_DIR=/app/backend/ml/artifacts \
    STATIC_DIR=/app/backend/static

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/api/v1/health" || exit 1

CMD ["scamshield-server"]
