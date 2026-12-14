// Ajustes do mapa (ver itens 1 a 6 abaixo).
// 1) O MapLibre às vezes só pinta o mapa quando é redimensionado. Este script força esse ajuste
//    logo depois de o mapa aparecer.
// 2) Calor que acompanha o zoom, sem JavaScript a cada quadro (desempenho):
//    - o raio é uma expressão de zoom do próprio MapLibre (calculada na placa de vídeo): fica no mínimo
//      vindo do servidor e cresce junto com as células da grade quando o zoom aproxima;
//    - a saturação (intensidade) é recalculada só quando o movimento termina, a partir dos pontos
//      visíveis, para que só as áreas mais densas *da vista atual* cheguem ao vermelho. Sem isso, ao
//      afastar o zoom os núcleos se sobrepõem e a cidade inteira fica vermelha.
(function () {
  // percentil das células de tela usado como referência: acima dele a cor satura no vermelho
  const PERCENTIL = 0.985;
  // densidade do MapLibre num campo uniforme ≈ 0,28 × (soma dos pesos numa célula raio × raio)
  const FATOR_NUCLEO = 0.28;
  const INTENSIDADE_MIN = 0.01;
  const INTENSIDADE_MAX = 5;
  // teto do raio: no zoom máximo (ZOOM_MAX) a célula da grade fina tem ~70 px, e o raio precisa ser
  // maior que ela, senão o calor vira bolinhas soltas
  const RAIO_MAX = 130;
  const ZOOM_MAX = 17; // nível de quarteirão; mais perto que isso a grade de ~40 m do calor não faz sentido

  function subplotDoMapa(gd) {
    return gd && gd._fullLayout && gd._fullLayout.map && gd._fullLayout.map._subplot;
  }

  function ajustar(gd) {
    const sp = subplotDoMapa(gd);
    if (!sp || !sp.map) return;
    sp.map.resize();
    sp.map.triggerRepaint();
  }

  function tracoCalor(gd) {
    return (gd._fullData || []).find((t) => t.type === "densitymap" && t.visible !== false);
  }

  function camadasCalor(map) {
    let estilo;
    try { estilo = map && map.getStyle(); } catch (e) { return []; }
    return estilo && estilo.layers ? estilo.layers.filter((c) => c.type === "heatmap") : [];
  }

  // raio em px pelo zoom: max(raio mínimo, 1,6 × tamanho da célula da grade na tela), até RAIO_MAX.
  // A célula dobra de tamanho a cada nível de zoom, por isso a interpolação exponencial de base 2.
  function raioPorZoom(tr) {
    const raioMin = (Array.isArray(tr.radius) ? tr.radius[0] : tr.radius) || 10;
    const meta = tr.meta || (tr._input && tr._input.meta);
    const passo = Array.isArray(meta) ? meta[0] : null;
    if (!passo) return raioMin;
    const c0 = (1.6 * passo * 512) / 360; // 1,6 célula em px no zoom 0
    const zIni = Math.log2(raioMin / c0), zFim = Math.log2(RAIO_MAX / c0);
    return ["interpolate", ["exponential", 2], ["zoom"], zIni, raioMin, zFim, RAIO_MAX];
  }

  function raioAtual(map, tr) {
    const r = raioPorZoom(tr);
    if (!Array.isArray(r)) return r;
    const [, , , zIni, raioMin, , raioMax] = r;
    return Math.min(Math.max(raioMin * Math.pow(2, map.getZoom() - zIni), raioMin), raioMax);
  }

  function aplicarRaio(gd) {
    const map = subplotDoMapa(gd) && subplotDoMapa(gd).map;
    const tr = tracoCalor(gd);
    if (!map || !tr) return;
    const expr = raioPorZoom(tr);
    camadasCalor(map).forEach((c) => map.setPaintProperty(c.id, "heatmap-radius", expr));
  }

  function calibrarCalor(gd) {
    const sp = subplotDoMapa(gd);
    const map = sp && sp.map;
    const camadas = camadasCalor(map);
    const tr = tracoCalor(gd);
    if (!tr || !camadas.length) return;

    const lat = tr.lat, lon = tr.lon, z = tr.z;
    const raio = raioAtual(map, tr);
    const zmin = tr.zmin || 0, zmax = tr.zmax || 1;
    const escala = 1 / Math.max(zmax - zmin, 1e-9);

    // só os pontos dentro da vista (com uma pequena folga)
    const lim = map.getBounds();
    const folga = (lim.getNorth() - lim.getSouth()) * 0.05;
    const n = lim.getNorth() + folga, s = lim.getSouth() - folga;
    const l = lim.getEast() + folga, o = lim.getWest() - folga;

    // projeção de Mercator feita à mão (bem mais rápida que map.project ponto a ponto)
    const mundo = 512 * Math.pow(2, map.getZoom());
    const somas = new Map();
    for (let i = 0; i < lat.length; i++) {
      const la = lat[i], lo = lon[i];
      if (la > n || la < s || lo > l || lo < o) continue;
      const w = Math.min(Math.max((z ? z[i] : 1) - zmin, 0) * escala, 1);
      if (w <= 0) continue;
      const x = ((lo + 180) / 360) * mundo;
      const y = (0.5 - Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) / (2 * Math.PI)) * mundo;
      const k = Math.floor(x / raio) * 1e7 + Math.floor(y / raio);
      somas.set(k, (somas.get(k) || 0) + w);
    }
    if (somas.size < 3) return;

    const valores = Float64Array.from(somas.values()).sort();
    const ref = valores[Math.min(valores.length - 1, Math.floor(valores.length * PERCENTIL))];
    let intensidade = 1 / (FATOR_NUCLEO * ref);
    intensidade = Math.min(Math.max(intensidade, INTENSIDADE_MIN), INTENSIDADE_MAX);
    camadas.forEach((c) => {
      const atual = map.getPaintProperty(c.id, "heatmap-intensity");
      if (typeof atual === "number" && Math.abs(atual - intensidade) / atual < 0.02) return;
      map.setPaintProperty(c.id, "heatmap-intensity-transition", { duration: 250, delay: 0 });
      map.setPaintProperty(c.id, "heatmap-intensity", intensidade);
    });
    gd.__intensidadeCalor = intensidade; // para inspeção/depuração
  }

  // 3) Sem inércia ao arrastar: o mapa para onde o mouse é solto. Com inércia, ele seguia deslizando
  //    ~1,5 s e, ao terminar (ou ao ser agarrado de novo), o Plotly redesenhava o mapa e cortava o
  //    arrasto seguinte, que parecia "travado". O Plotly chama dragPan.enable() sem opções a cada
  //    atualização, por isso a função é envolvida para sempre aplicar maxSpeed 0.
  function semInercia(map) {
    const dp = map.dragPan;
    if (!dp || dp.__semInercia) return;
    const enableOriginal = dp.enable.bind(dp);
    dp.enable = (opcoes) => enableOriginal(Object.assign({}, typeof opcoes === "object" ? opcoes : {}, { maxSpeed: 0 }));
    dp.__semInercia = true;
    if (dp.isEnabled()) dp.enable();
  }

  // 6) Camadas próprias no MapLibre: malha de bairros, perímetros e contorno da região selecionada.
  //    Ficam fora do Plotly porque, nele, ligar ou desligar uma camada redesenhava o mapa inteiro
  //    (0,4–2,3 s). Aqui, ligar um perímetro é só trocar a visibilidade da camada. A lista de camadas
  //    (CONFIG_CAMADAS) e os GeoJSON vêm do app.py; o estado vem do callback "camadas" (abaixo).
  const ESTADO = { config: null, perimetro: [], regiao: null };
  window.__camadasMapa = ESTADO; // para inspeção/depuração

  function urlGeo(fonte) {
    let prefixo = "/";
    try { prefixo = JSON.parse(document.getElementById("_dash-config").textContent).requests_pathname_prefix || "/"; } catch (e) {}
    const base = window.location.origin + prefixo + "geo/";
    return fonte === "regiao" ? base + "regiao.geojson?nome=" + encodeURIComponent(ESTADO.regiao || "")
                              : base + fonte + ".geojson";
  }

  function garantirCamadas(map) {
    if (!ESTADO.config || !map) return;
    let estilo;
    try { estilo = map.getStyle(); } catch (e) { return; }
    if (!estilo || !estilo.layers) return;
    ESTADO.config.forEach((c) => {
      const fonte = "geo-" + c.fonte, id = "cam-" + c.id;
      // o contorno da região começa vazio e é preenchido em aplicarEstado
      if (!map.getSource(fonte)) {
        const dados = c.fonte === "regiao" ? { type: "FeatureCollection", features: [] } : urlGeo(c.fonte);
        map.addSource(fonte, { type: "geojson", data: dados, tolerance: 0.5 });
      }
      if (!map.getLayer(id)) {
        // "largura" pode ser um número ou uma expressão de zoom do MapLibre (ruas)
        const camada = c.tipo === "fill"
          ? { id, type: "fill", source: fonte, paint: { "fill-color": c.cor } }
          : { id, type: "line", source: fonte, paint: { "line-color": c.cor, "line-width": c.largura || 1 },
              layout: { "line-join": "round", "line-cap": "round" } };
        if (c.zoom_min) camada.minzoom = c.zoom_min;
        map.addLayer(camada);
      }
    });
    // ordem: camadas "sob_calor" logo acima do fundo, embaixo dos traços do Plotly; as demais no topo.
    // Só move quando está fora de ordem (cada troca de ordem redesenha o mapa).
    const ids = map.getStyle().layers.map((l) => l.id);
    const plotly = ids.filter((id) => id.startsWith("plotly-trace-layer"));
    if (plotly.length) {
      const primeiro = ids.indexOf(plotly[0]), ultimo = ids.indexOf(plotly[plotly.length - 1]);
      ESTADO.config.forEach((c) => {
        const id = "cam-" + c.id, pos = ids.indexOf(id);
        if (c.sob_calor && pos > primeiro) map.moveLayer(id, plotly[0]);
        if (!c.sob_calor && pos < ultimo) map.moveLayer(id);
      });
    }
    aplicarEstado(map);
  }

  function aplicarEstado(map) {
    if (!ESTADO.config || !map) return;
    const ligados = new Set(ESTADO.perimetro || []);
    ESTADO.config.forEach((c) => {
      const id = "cam-" + c.id;
      if (!map.getLayer(id)) return;
      const vis = !c.chave || ligados.has(c.chave) ? "visible" : "none";
      if (map.getLayoutProperty(id, "visibility") !== vis) map.setLayoutProperty(id, "visibility", vis);
    });
    // contorno da região: baixado aqui e entregue pronto ao MapLibre. Passar a URL e trocá-la com o
    // download em andamento faz o MapLibre cancelar o pedido e emitir um erro, e o Plotly trata
    // qualquer erro do mapa durante uma atualização como falha e descarta os dados novos do calor.
    const fonte = map.getSource("geo-regiao");
    if (fonte && fonte.__regiao !== ESTADO.regiao) {
      const regiao = (fonte.__regiao = ESTADO.regiao);
      fetch(urlGeo("regiao")).then((r) => r.json()).then((geo) => {
        if (fonte.__regiao === regiao && map.getSource("geo-regiao") === fonte) fonte.setData(geo);
      }).catch(() => {});
    }
  }

  window.__aplicarCamadasMapa = function () {
    const sp = subplotDoMapa(document.querySelector("#mapa .js-plotly-plot"));
    if (sp && sp.map) garantirCamadas(sp.map);
  };

  // junta vários eventos seguidos numa única execução no próximo quadro
  function umaVezPorQuadro(fn) {
    let pendente = false;
    return () => {
      if (pendente) return;
      pendente = true;
      requestAnimationFrame(() => { pendente = false; fn(); });
    };
  }

  function ligarMapa(gd) {
    const sp = subplotDoMapa(gd);
    const map = sp && sp.map;
    if (map) semInercia(map);
    if (map && map.getMaxZoom() !== ZOOM_MAX) map.setMaxZoom(ZOOM_MAX);
    if (!map || map.__calorDinamico) return;
    map.__calorDinamico = true;
    map.on("moveend", () => calibrarCalor(gd)); // fim do arraste ou do zoom
    // a cada mudança de estilo (o Plotly recriou o calor, por exemplo): o Plotly redefine o raio como
    // número fixo, então volta a expressão de zoom; e confere as camadas próprias e a ordem delas.
    // As duas coisas só mexem no mapa quando algo está diferente, então não entram em ciclo.
    map.on("styledata", umaVezPorQuadro(() => { aplicarRaio(gd); garantirCamadas(map); }));
    aplicarRaio(gd);
    garantirCamadas(map);
    calibrarCalor(gd);
  }

  function ligar() {
    const gd = document.querySelector("#mapa .js-plotly-plot");
    if (!gd || typeof gd.on !== "function") return;
    if (!gd.__ajusteMapa) {
      gd.__ajusteMapa = true;
      gd.on("plotly_afterplot", () => {
        ligarMapa(gd);
        // o Plotly recria a camada do calor ao trocar os dados: reaplica o raio e recalibra
        aplicarRaio(gd);
        calibrarCalor(gd);
      });
      [300, 1000].forEach((ms) => setTimeout(() => { ajustar(gd); ligarMapa(gd); aplicarRaio(gd); calibrarCalor(gd); }, ms));
    }
    ligarMapa(gd);
  }

  new MutationObserver(ligar).observe(document.documentElement, { childList: true, subtree: true });
})();

// 4) Enquadramento da região escolhida (callback do Dash no navegador, ver app.py).
//    Recebe o retângulo [oeste, sul, leste, norte] e devolve um Patch da figura com o centro e o
//    zoom que fazem a região caber no mapa, calculados pelo tamanho real do mapa na tela
//    (projeção de Mercator; no MapLibre o mundo tem 512 × 2^zoom px). O enquadramento fica dentro da
//    figura: mexer direto no MapLibre não adianta, o Dash reaplica a figura e desfaz o zoom.
//    O uirevision novo faz o Plotly trocar a posição em que o usuário deixou o mapa (arrastando ou
//    pela roda) pela da região; entre uma região e outra, ele mantém a posição do usuário.
window.dash_clientside = Object.assign({}, window.dash_clientside, {
  mapa: {
    // 5) Retângulo visível [oeste, sul, leste, norte]: o da região escolhida ou, depois que o usuário
    //    arrasta ou dá zoom, o que o Plotly informa no relayoutData. Fica no navegador para não fazer
    //    uma ida ao servidor a mais a cada arraste; o servidor só é chamado com o retângulo pronto.
    // 6) Perímetros ligados e região selecionada: guarda o estado e aplica no MapLibre.
    camadas: function (config, perimetro, regiao) {
      const estado = window.__camadasMapa;
      if (estado) {
        estado.config = config;
        estado.perimetro = perimetro || [];
        estado.regiao = regiao;
        window.__aplicarCamadasMapa();
      }
      return Date.now();
    },
    vista: function (relayout, enquadrado) {
      const dc = window.dash_clientside;
      const origem = (dc.callback_context.triggered[0] || {}).prop_id || "";
      if (origem.startsWith("enquadramento")) return enquadrado ? enquadrado.bbox : dc.no_update;
      const cantos = relayout && relayout["map._derived"] && relayout["map._derived"].coordinates;
      if (!cantos) return dc.no_update;
      const lons = cantos.map((c) => c[0]), lats = cantos.map((c) => c[1]);
      return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    },
    enquadrar: function (dados) {
      const dc = window.dash_clientside;
      const bbox = dados && dados.bbox;
      if (!bbox) return dc.no_update;
      const el = document.getElementById("mapa");
      const largura = (el && el.clientWidth) || 700, altura = (el && el.clientHeight) || 550;
      const folga = 28;
      const [o, s, l, n] = bbox;
      const y = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const zx = Math.log2(((largura - 2 * folga) * 360) / (512 * Math.max(l - o, 1e-6)));
      const zy = Math.log2(((altura - 2 * folga) * 2 * Math.PI) / (512 * Math.max(y(n) - y(s), 1e-9)));
      const zoom = Math.min(zx, zy, 16.5);
      const ym = (y(n) + y(s)) / 2;
      const lat = ((2 * Math.atan(Math.exp(ym)) - Math.PI / 2) * 180) / Math.PI;
      const patch = new dc.Patch();
      patch.assign(["layout", "map", "center"], { lat: lat, lon: (o + l) / 2 });
      patch.assign(["layout", "map", "zoom"], zoom);
      patch.assign(["layout", "uirevision"], "regiao-" + dados.t);
      return patch.build();
    },
  },
});
