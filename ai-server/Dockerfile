FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CACHE_DIR=/app/doodle_cache \
    BUCKET_CACHE_SIZE=2 \
    ITEM_CACHE_SIZE=128

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Small CLIP vision/text model for naming separate objects in doodles.
RUN mkdir -p /app/models/clip_vit_b32 \
    && python -c "import urllib.request as u; base='https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/'; files=[('tokenizer.json','tokenizer.json'),('onnx/text_model_quantized.onnx','text_model.onnx'),('onnx/vision_model_quantized.onnx','vision_model.onnx')]; [u.urlretrieve(base + src, '/app/models/clip_vit_b32/' + dst) for src, dst in files]"

COPY prompt_bank.py guess_features.py ai_neural.py ai_vision.py ai_doodle_engine.py ai_trainer.py main.py ./

EXPOSE 7865

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7865", "--workers", "1"]
