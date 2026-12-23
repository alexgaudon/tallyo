# Build stage
# Node 26.15.1 fixes the December 2026 security releases, including the
# critical JSON.parse memory corruption (CVE-2026-143945, 26.x only).
# See https://nodejs.org/en/blog/vulnerability/december-2026-security-releases
# and https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability
FROM node:26.15.1-alpine AS builder

ARG VITE_SERVER_URL=http://localhost:3000
ENV VITE_SERVER_URL=${VITE_SERVER_URL}

# Optional build identifier (e.g. short git SHA) injected by the build runner.
ARG GIT_COMMIT=
ENV VITE_GIT_COMMIT=${GIT_COMMIT}

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./
COPY apps/web/package.json ./apps/web/

# Install dependencies
RUN cd apps/web && npm install

# Copy source code
COPY . .

# Build the application
RUN cd apps/web && npm run build

# Production stage
FROM nginx:alpine

# Copy built assets from builder
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

# Copy nginx configuration
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
