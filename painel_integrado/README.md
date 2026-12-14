# Curitiba de Volta ao Centro — IPPUC

Painel de monitoramento urbano e econômico do programa Curitiba de Volta ao Centro. Aplicação integrada com página inicial, estatística descritiva, indicadores econômicos, mapa interativo e notas técnicas. Uma origem, um servidor Python, sem iframes e sem redirecionamento para servidores de outros módulos.

## Abrir no Windows

1. Extraia **todo** o ZIP para uma pasta local, por exemplo `C:\IPPUC`.
2. Instale Python 3.12 (64 bits) pelo site https://www.python.org/downloads/ e marque **Add python.exe to PATH**.
3. Dê dois cliques em `ABRIR_PAINEL.bat`. Na primeira execução, o instalador cria um ambiente virtual e baixa as bibliotecas. Não é necessário baixar o repositório ou ter as bases originais.
4. O navegador abrirá `http://127.0.0.1:8080/`. Mantenha a janela de terminal aberta. Para fechar o painel, feche o terminal ou use Ctrl+C.

Se o navegador não abrir, digite o endereço manualmente. Se ocorrer erro, copie a mensagem do terminal. Não é necessário conhecimento de Python.

**Mapa comparativo:** o mapa principal funciona sem Node. Para habilitar também a versão original com até seis mapas simultâneos, instale Node.js LTS e execute `PREPARAR_MAPA_COMPARATIVO.bat` (internet necessária para instalação e compilação). Depois abra a página Mapa interativo e clique em Mapa comparativo. Ambas as versões usam o mesmo servidor e navegação; não há iframe. Os dados já estão incluídos.

## Padrão visual

Utiliza a marca IPPUC do repositório, Roboto (fallback Segoe UI), cabeçalho verde #00593a, destaque #008a4f, filete #8cc63f, fundo #ecedec, SERC em azul #1b5e9e, restante da cidade em laranja #eb6834 e Curitiba em verde #008a4f. As cores específicas de variáveis e escalas de calor permanecem distintas. A tipografia Roboto é carregada pela web; sem internet, utiliza a fonte local de fallback. Não se afirma homologação da identidade visual.

## Dados e metodologia

- As bases tratadas de todos os módulos estão no pacote. Nenhuma base bruta foi adicionada.
- A aba descritiva usa a lógica de agregação original, agora em componentes Dash nativos. Filtros de visualização ficam na barra lateral e tabelas/CSV nos respectivos quadros.
- A aba de indicadores usa os mesmos CSV e YAML de cálculo originais, com ajuste somente da configuração visual e do tipo de leitura de strings nulas no dashboard.
- A aba mapa preserva o processamento original e a implementação comparativa alternativa. A versão comparativa depende de compilação Node.
- As notas técnicas reúnem as regras descritivas, as fórmulas/notas dos indicadores e a documentação do mapa. As referências ao Decreto 420 e aos Decretos 418–422 nas explicações foram corrigidas para 2026; a marca temporal indicativa no mapa original não foi alterada.
- Filtros não foram sincronizados artificialmente entre módulos: os universos e períodos são diferentes. Nenhuma conclusão causal deve ser obtida somente a partir dos contrastes pré/pós.
- Antes de publicar, o responsável pelos dados deve revisar o risco de identificação indireta na base espacial, validar os números e aprovar a marca e as notas técnicas.

## Manutenção

`portal.py` é a entrada; `portal_shared.py` e `institucional/` definem o padrão visual e a navegação. Cada módulo tem rota própria e compartilha a mesma instância Flask. Os scripts de preparação de dados foram preservados. Não copie bases originais que tenham identificadores pessoais para o repositório público.

## Estado da validação

Consulte `VALIDACAO.md`. A integração foi implementada no código, mas não equivale a uma implantação homologada; a execução no navegador com todas as dependências precisa ser confirmada.
