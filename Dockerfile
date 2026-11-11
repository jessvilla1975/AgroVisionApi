# Imagen de AgroVision para una VM de Compute Engine.
# El cliente queda servido por el mismo proceso de Node, en el puerto 8080.
# Los pesos .pt y los proyectos no van dentro de la imagen: se montan en disco.

FROM node:20-bookworm-slim AS client
WORKDIR /src/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client ./
ARG VITE_MAPBOX_TOKEN=
ENV VITE_API_URL=/api
ENV VITE_MAPBOX_TOKEN=$VITE_MAPBOX_TOKEN
RUN npm run build

# Python 3.12: tifffile 2026.9.20 no se instala en 3.11.
FROM python:3.12-slim-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl gnupg \
      libgl1 libglib2.0-0 libgomp1 \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./
# En el índice cu128 la versión es 2.11.0+cu128. Sin ese sufijo pip no
# encuentra el paquete. El índice extra es PyPI, de donde salen las
# dependencias. Sin GPU, PyTorch usa la CPU.
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir "torch==2.11.0+cu128" "torchvision==0.26.0+cu128" \
         --index-url https://download.pytorch.org/whl/cu128 \
         --extra-index-url https://pypi.org/simple \
    && grep -vE '^(torch|torchvision)==' requirements.txt > /tmp/requirements.cuda.txt \
    && pip install --no-cache-dir --upgrade-strategy only-if-needed -r /tmp/requirements.cuda.txt

COPY server ./server
WORKDIR /app/server
RUN npm ci --omit=dev

COPY --from=client /src/client/dist /app/client/dist

ENV PORT=8080 \
    NODE_ENV=production \
    DETECTION_PYTHON=python \
    TRAINING_PYTHON=python \
    DATASETS_PATH=/data/datasets

EXPOSE 8080
CMD ["node", "index.js"]
