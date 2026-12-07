FROM python:3.13-slim

# Hugging Face Spaces roda o contêiner com o usuário 1000
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

COPY --chown=user . .

EXPOSE 7860
# --preload carrega os dados uma vez e os workers compartilham a memória
CMD ["gunicorn", "wsgi:server", "--bind", "0.0.0.0:7860", "--workers", "2", "--threads", "4", "--timeout", "120", "--preload"]
