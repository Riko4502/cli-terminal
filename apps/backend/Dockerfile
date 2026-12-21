# ── Build stage ──
FROM golang:1.26-alpine AS builder

ENV GOTOOLCHAIN=auto

WORKDIR /app

# Install dependencies
RUN apk add --no-cache git

# Copy go mod files
COPY apps/backend/go.mod apps/backend/go.sum ./
RUN go mod download

# Copy source code
COPY apps/backend/ .

# Build with version info
ARG VERSION=dev
ARG COMMIT_SHA=unknown
RUN CGO_ENABLED=0 GOOS=linux go build \
    -ldflags="-s -w -X main.version=${VERSION} -X main.commitSHA=${COMMIT_SHA}" \
    -a -installsuffix cgo -o server ./cmd/server

# ── Production stage ──
FROM alpine:3.20

# Labels for image metadata
LABEL org.opencontainers.image.source="https://github.com/cli-terminal/cli-terminal"
LABEL org.opencontainers.image.description="CLI Terminal Backend Service"

# Install bash for PTY
RUN apk add --no-cache bash && \
    addgroup -S appgroup && \
    adduser -S appuser -G appgroup

WORKDIR /app

# Copy binary
COPY --from=builder --chown=appuser:appgroup /app/server .

USER appuser

EXPOSE 8080

CMD ["./server"]
