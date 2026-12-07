"""Ponto de entrada do gunicorn no Hugging Face Spaces (o app.py segue rodando sozinho no PC)."""
from app import app

server = app.server
