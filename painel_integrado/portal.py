"""Painel integrado. Inicie somente este processo; todas as abas usam a mesma origem."""
import importlib.util
import os
import sys
from pathlib import Path
from html import escape
import json
import threading
import webbrowser
from flask import send_from_directory, abort, redirect
import yaml
import mistune
from portal_shared import ROOT, server, page, index_for, nav


def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    sys.modules[name]=module
    spec.loader.exec_module(module)
    return module

A1=ROOT/'painel 1'/'painel'; A2=ROOT/'aba2_indicadores_economicos'; A3=ROOT/'aba3_mapa'; NEXT=ROOT/'aba3_next'/'out'
# Unique applications on one server; distinct callback/asset routes isolate page-local IDs.
descritiva=load('descritiva',A1/'app_dash.py')
descritiva.mount(server,index_for('descritiva'))
economicos=load('economicos',A2/'3_Scripts'/'3_3_dashboard'/'app.py')
docmapa=load('documentacao',A3/'documentacao.py')
# A Aba 3 é a versão em Next.js (aba3_next), servida já compilada em /mapa/. A pasta aba3_mapa fica
# para os dados, a documentação e o preparo das bases.

@server.route('/')
def inicio():
    # Real SERC perimeter / bairro geometry, simplified for the decorative overview.
    geo=json.loads((A3/'dados'/'serc_perimetro.geojson').read_text(encoding='utf-8'))
    bairros=json.loads((A3/'dados'/'bairros.geojson').read_text(encoding='utf-8'))
    def rings(g):
        if g['type']=='Polygon':return g['coordinates']
        if g['type']=='MultiPolygon':return [a for poly in g['coordinates'] for a in poly]
        return []
    allrings=[ring for f in bairros['features'] for ring in rings(f['geometry'])]
    pts=[p for ring in allrings for p in ring]; x0=min(p[0] for p in pts); x1=max(p[0] for p in pts); y0=min(p[1] for p in pts); y1=max(p[1] for p in pts)
    scale=min(370/(x1-x0),250/(y1-y0)); ox=(400-(x1-x0)*scale)/2; oy=(280-(y1-y0)*scale)/2
    def path(r): return 'M'+' L'.join(f'{ox+(p[0]-x0)*scale:.1f},{oy+(y1-p[1])*scale:.1f}' for p in r[::max(1,len(r)//180)])+' Z'
    bg=''.join(f'<path d="{path(r)}" fill="#f6faf7" stroke="#99b7a6" stroke-width="0.55"/>' for r in allrings)
    fg=''.join(f'<path d="{path(r)}" fill="#1b5e9e" fill-opacity=".86" stroke="#00593a" stroke-width="1.3"/>' for f in geo['features'] for r in rings(f['geometry']))
    art='<svg viewBox="0 0 400 280" role="img" aria-label="Município de Curitiba com perímetro do SERC em azul">'+bg+fg+'<rect x="18" y="250" width="9" height="9" fill="#1b5e9e"/><text x="33" y="259" font-size="10" fill="#00593a">SERC · representação de referência</text></svg>'
    content='''<section class="portal-hero"><div class="portal-hero-text"><div class="portal-kicker">Monitoramento urbano · transparência pública</div><h1>Curitiba de<br>Volta ao Centro</h1><p>Acompanhe a evolução urbana e econômica da região central e sua participação no conjunto da cidade. Explore os dados, os indicadores e a distribuição territorial dos alvarás.</p><p class="portal-law">Lei Complementar nº 150/2025 · Decretos nº 418 a 422/2026</p></div><div class="portal-art">'''+art+'''</div></section><h2 class="portal-section-title">Explore os dados</h2><section class="portal-grid" aria-label="Módulos do painel"><a class="portal-card" href="/descritiva/"><span class="num">01 · QUANTITATIVOS</span><h2>Estatística descritiva</h2><p>Alvarás de construção e comerciais, CVCOs, área, unidades residenciais e perfil dos lotes.</p><span class="link">Explorar dados →</span></a><a class="portal-card" href="/indicadores/"><span class="num">02 · MONITORAMENTO</span><h2>Indicadores econômicos</h2><p>Indicadores ECO, evolução temporal, recortes territoriais e comparação por marcos do programa.</p><span class="link">Explorar indicadores →</span></a><a class="portal-card" href="/mapa/"><span class="num">03 · TERRITÓRIO</span><h2>Mapa interativo</h2><p>Concentração de alvarás comerciais, aberturas, fechamentos e estoque ativo por região.</p><span class="link">Explorar mapa →</span></a></section><section class="portal-context"><article><h2>Sobre o recorte territorial</h2><p>O Setor Especial da Região Central (SERC) é analisado em comparação com o restante do município. As abas podem ter períodos, critérios e filtros distintos.</p></article><article><h2>Metodologia e fontes</h2><p>Consulte as regras de tratamento, definições, fórmulas, limites de interpretação e fontes de dados de cada módulo.</p><a href="/notas/">Acessar notas técnicas →</a></article></section>'''
    return page('Curitiba de Volta ao Centro','inicio',content)

md=mistune.create_markdown(escape=True,plugins=['table'])
@server.route('/notas/')
def notas():
    a1='''## 1. Estatística descritiva\nAba de quantitativos do SERC, restante da cidade e Curitiba. Construção e CVCO têm dados a partir de 2016; alvarás comerciais, a partir de 2015.\n\n- Curitiba inclui o SERC. Restante da cidade = Curitiba menos SERC.\n- CVCO: exclui regularizações e casos marcados pelo IPPUC que só existem no SERC.\n- Área: área liberada nos alvarás de construção; área construída nos CVCOs.\n- Alvarás comerciais: recorte SERC pelo OBJECTID do arquivo do SERC; atividade pelo CNAE principal revisado. Autônomos não têm CNAE.\n- Funcionamento e tipo de negócio afetam apenas alvarás comerciais. Situação é fotografia cadastral, não segue período; lotes também não variam com o filtro anual.\n- Crescimento por atividade: compara 2015–2019 com 2021–2025, exige pelo menos 30 alvarás no SERC no primeiro período e não segue o filtro anual.\n- Aumento de registros entre 2020 e 2021 pode estar associado a mudança cadastral; não interpretar automaticamente como crescimento econômico real.\n- Gráficos mostram ajuda contextual e tabelas para conferência e exportação em CSV.\n\nBases tratadas: alvarás comerciais Curitiba/SERC, alvarás de construção, CVCO, lotes SERC e dicionário CNAE.\n'''
    cfg=yaml.safe_load((A2/'2_Metadados'/'2_1_configuracoes'/'indicadores.yaml').read_text(encoding='utf-8'))
    eco='<h2>2. Indicadores econômicos</h2><p>Os valores são obtidos das tabelas previamente calculadas; contagens são somadas, razões são recalculadas a partir da soma de numeradores e denominadores, e permanência usa o último ponto da curva do marco selecionado. As notas abaixo vêm da configuração original dos indicadores.</p>'
    for k,v in cfg['indicadores'].items():
        available=k in economicos.dados.indicadores
        formula=v.get('formula','')
        note=''.join('<li>'+escape(str(n))+'</li>' for n in (v.get('notas') or []))
        eco+=f'<details><summary>{escape(k)} · {escape(str(v["nome"]))}'+('' if available else ' · Sem dados no extrato')+f'</summary><p><strong>Tipo:</strong> {escape(str(v["tipo"]))}</p><p><strong>Fórmula:</strong> {escape(str(formula))}</p><ul>{note}</ul></details>'
    eco+='<h3>Notas comuns</h3><ul>'+''.join('<li>'+escape(str(n))+'</li>' for n in cfg.get('notas_comuns',[]))+'</ul>'
    mapdocs='<h2>3. Mapa interativo</h2>'+''.join('<details><summary>'+escape(t)+'</summary>'+md(s)+'</details>' for _,t,s in docmapa.SECOES)
    intro='<h1>Notas técnicas e fontes</h1><p>O painel apresenta medidas descritivas e de monitoramento. Comparações antes e depois do programa não demonstram efeito causal sem estratégia de identificação adequada. Os dados e regras originais foram preservados; as diferenças de recorte devem ser consideradas na leitura.</p><p><strong>Marcos legais:</strong> LC 150 de 18/12/2025 e Decretos 418–422 de 31/03/2026. O gráfico anual do mapa original usa uma marca indicativa anterior, que precisa de validação metodológica.</p>'
    return page('Notas técnicas','notas','<article class="portal-doc">'+intro+md(a1)+eco+mapdocs+'</article>')

# Aba 3: site estático do Next.js (aba3_next/out), compilado com NEXT_PUBLIC_BASE_PATH=/mapa.
@server.route('/mapa/',defaults={'path':''})
@server.route('/mapa/<path:path>')
def mapa(path):
    if not (NEXT/'index.html').exists():
        return page('Mapa interativo','mapa','<article class="portal-doc"><h1>Mapa interativo</h1><p>O mapa precisa ser compilado uma vez com o arquivo PREPARAR_MAPA.bat (requer Node.js).</p></article>'),503
    candidate=NEXT/path
    if candidate.is_dir():path=(path.rstrip('/')+'/index.html').lstrip('/')  # com /, não \ (Windows)
    resp=send_from_directory(NEXT,path)
    # o .gz é descompactado pelo próprio mapa; sem isso o navegador descompacta antes e o mapa não abre
    if path.endswith('.gz'):resp.headers.pop('Content-Encoding',None)
    return resp

@server.route('/mapa')
def mapa_sem_barra():return redirect('/mapa/')

# Endereço antigo do mapa comparativo, que agora é o próprio mapa interativo.
@server.route('/comparativo/',defaults={'path':''})
@server.route('/comparativo/<path:path>')
def comparativo(path):return redirect('/mapa/'+path)

@server.route('/saude')
def saude():return {'status':'ok','modulos':['descritiva','indicadores','mapa'],'mapa_compilado':(NEXT/'index.html').is_file()}

if __name__=='__main__':
    port=int(os.environ.get('IPPUC_PORT','8080'))
    if os.environ.get('IPPUC_SEM_NAVEGADOR')!='1':
        threading.Timer(2,lambda:webbrowser.open(f'http://127.0.0.1:{port}/')).start()
    print(f'Painel IPPUC: http://127.0.0.1:{port}/',flush=True)
    server.run(host='127.0.0.1',port=port,debug=False,use_reloader=False)
