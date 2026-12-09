# ============================================================
# Stage 1: Build frontend
# ============================================================
FROM node:20-alpine AS frontend-build

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ============================================================
# Stage 2: Python backend + serve frontend static files
# ============================================================
FROM python:3.13-slim

WORKDIR /app

# Install backend dependencies
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source
COPY backend/ ./

# 构建时断网验证词表完整性，避免首次上传才发现需要下载。
RUN --network=none python -c "import config, tiktoken; tiktoken.get_encoding('cl100k_base')"

# Copy frontend build output
COPY --from=frontend-build /app/frontend/dist ./static

# Create required directories
RUN mkdir -p uploads chunk_results

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
