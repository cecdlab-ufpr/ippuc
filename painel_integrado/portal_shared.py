"""Servidor e identidade visual compartilhados por todas as páginas."""
from pathlib import Path
from flask import Flask
from html import escape
ROOT=Path(__file__).resolve().parent
server=Flask(__name__,static_folder=str(ROOT/'institucional'),static_url_path='/institucional')
NAV=[('inicio','/','Início'),('descritiva','/descritiva/','01 · Estatística descritiva'),('indicadores','/indicadores/','02 · Indicadores econômicos'),('mapa','/mapa/','03 · Mapa interativo'),('notas','/notas/','Notas técnicas')]
def nav(active):
    links=''.join(f'<a href="{url}"'+(' aria-current="page"' if key==active else '')+f'>{escape(label)}</a>' for key,url,label in NAV)
    return '<header class="portal-top"><a class="portal-brand" href="/" aria-label="IPPUC — página inicial"><img src="/institucional/ippuc.svg" alt="IPPUC"><span>Curitiba de Volta ao Centro</span></a><nav class="portal-links" aria-label="Navegação principal">'+links+'</nav></header>'

def index_for(active):
    return '''<!DOCTYPE html><html lang="pt-BR"><head>{%metas%}<title>{%title%}</title>{%favicon%}{%css%}<link rel="stylesheet" href="/institucional/portal.css"></head><body>'''+nav(active)+'''{%app_entry%}<footer>{%config%}{%scripts%}{%renderer%}</footer></body></html>'''

def page(title,active,body):
    return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+escape(title)+' | IPPUC</title><link rel="icon" href="/institucional/ippuc.svg"><link rel="stylesheet" href="/institucional/portal.css"></head><body class="portal-home">'+nav(active)+'<main class="portal-main">'+body+'</main><footer class="portal-footer"><span>Instituto de Pesquisa e Planejamento Urbano de Curitiba · IPPUC</span><span><a href="https://www.ippuc.org.br/" target="_blank" rel="noopener">Portal institucional</a> · <a href="https://hipervisor.ippuc.org.br/" target="_blank" rel="noopener">Hipervisor</a></span></footer></body></html>'
