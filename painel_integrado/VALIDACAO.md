# Registro da integração e validação

## Verificações executadas

- Todos os arquivos Python compilaram sem erro de sintaxe.
- O JavaScript original do mapa passou na verificação de sintaxe do Node.
- Os arquivos de dados tratados e geográficos foram comparados byte a byte com os originais por SHA-256, sem alteração.
- A base binária compactada da versão comparativa foi descompactada e conferida com o tamanho definido no seu cabeçalho original.
- A leitura do CSV de indicadores econômicos, usando pandas 2.2.3, carregou ECO-01 a ECO-08 e o período de janeiro de 2015 a maio de 2026. Sem avisos de incompatibilidade de configuração.
- A lógica de indicadores econômicos foi exercitada em 192 combinações de indicador, linha, marco e período, usando os dados reais do CSV. Não houve exceção. Os componentes de interface foram simulados, portanto este não é teste no navegador.
- A lógica descritiva adaptada foi exercitada em 48 combinações de período, distribuição, atividades e território com dados sintéticos de mesmo esquema, incluindo 2015 (sem construção/CVCO), sem exceção. Não se trata de validação dos números reais.
- Busca textual por referências promocionais da equipe nas fontes públicas e documentação e remoção dos arquivos de logotipo correspondentes.

## Ainda necessário antes de apresentação ou publicação

O ambiente de edição não tinha Dash, Flask nem PyArrow e não permitiu instalar as dependências a partir do índice de pacotes. Portanto **não foi possível executar o servidor completo, ler os Parquet reais, testar callbacks pelo navegador ou compilar a versão Next.js**. A validação visual completa em tela e a compatibilidade efetiva das dependências devem ser feitas no computador de destino. O instalador inclui as dependências do portal, separadas das de preparação das bases; ele não foi executado em Windows neste ambiente.

1. Abrir `ABRIR_PAINEL.bat` e conferir que as três páginas carregam sem erros.
2. Conferir os filtros de período e demais controles; baixar CSV na aba descritiva; abrir fórmulas, notas e tabelas na aba de indicadores; clicar no mapa, dar zoom, alternar recortes e indicadores.
3. Conferir os totais contra os painéis originais, mantendo o mesmo universo e critérios. A aba descritiva padrão inclui todos os funcionamentos, enquanto o mapa exclui remoto por padrão. A aba econômica usa períodos mensais e alcança 2026; as abas descritiva e mapa terminam em 2025. Não equiparar totais sem alinhar as regras.
4. Validar a linha indicativa do programa no mapa original (2024,5) frente ao marco legal da LC 150/2025 e aos decretos de 2026. Não houve alteração automática do marco gráfico.
5. Compilar e testar a versão comparativa, se for usada na apresentação.
6. Revisar a identidade visual com o IPPUC e testar a interface em 1366×768 e 1920×1080, incluindo redimensionamento.
7. Antes de disponibilizar publicamente, fazer avaliação de privacidade e risco de reidentificação indireta nos dados espaciais, licenças, segurança, acessibilidade e infraestrutura de implantação. O servidor local é de demonstração, não um servidor de produção.

A entrega não modifica o repositório remoto nem declara homologação ou aprovação pelo IPPUC. A validação metodológica continua sob responsabilidade do responsável técnico.
