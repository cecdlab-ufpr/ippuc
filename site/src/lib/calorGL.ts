// Camada de calor própria, desenhada direto na placa de vídeo (WebGL2) dentro do MapLibre.
//
// Por que: na camada "heatmap" do MapLibre, cada troca de filtro vira um GeoJSON que o MapLibre
// reprocessa e recorta em pedaços (60–150 ms). Aqui as células da grade vão como um vetor de números
// direto para a placa de vídeo (~1 ms) e os 3 níveis de detalhe da cidade inteira ficam prontos ao mesmo
// tempo: arrastar e dar zoom não recalcula nada, só escolhe qual nível desenhar.
//
// O desenho segue a mesma fórmula do heatmap do MapLibre (núcleo gaussiano somado numa textura com 1/4
// ou 1/2 da resolução da tela), mas a densidade é pintada em faixas de cor, não numa rampa contínua.

import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapaML } from 'maplibre-gl';

export interface Parametros {
  nivel: number; // qual nível desenhar
  raio: number; // raio do núcleo em px
  zmax: number; // contagem que já vale peso 1
  intensidade: number;
}

// faixas de cor: a densidade em que cada uma começa (1 = vermelho) e a cor RGBA (alfa 0–1)
export type Faixas = [number, [number, number, number, number]][];

const VS_PONTOS = `#version 300 es
in vec2 a_canto;          // canto do quadrado em volta do ponto (-1..1)
in vec3 a_cel;            // x, y (Mercator, relativo à origem) e contagem
uniform mat4 u_matriz;
uniform vec2 u_px;        // tamanho de 1 px em coordenadas de recorte
uniform float u_raio, u_intensidade, u_zmax;
out vec2 v_ext;
out float v_peso;
const float ZERO = 1.0 / 255.0 / 16.0;
const float G = 0.3989422804014327;
void main() {
  float w = min(a_cel.z / u_zmax, 1.0);
  v_peso = w;
  // tamanho do quadrado: até onde o núcleo ainda soma algo visível (igual ao MapLibre)
  float s = sqrt(max(-2.0 * log(ZERO / w / u_intensidade / G), 0.0)) / 3.0;
  v_ext = s * a_canto;
  vec4 p = u_matriz * vec4(a_cel.xy, 0.0, 1.0);
  p.xy += v_ext * u_raio * u_px * p.w;
  gl_Position = w > 0.0 ? p : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FS_PONTOS = `#version 300 es
precision highp float;
in vec2 v_ext;
in float v_peso;
uniform float u_intensidade;
out vec4 cor;
void main() {
  float d = -4.5 * dot(v_ext, v_ext);
  cor = vec4(v_peso * u_intensidade * 0.3989422804014327 * exp(d), 0.0, 0.0, 1.0);
}`;

const VS_TELA = `#version 300 es
in vec2 a_canto;
out vec2 v_uv;
void main() {
  v_uv = a_canto * 0.5 + 0.5;
  gl_Position = vec4(a_canto, 0.0, 1.0);
}`;

// Pinta em faixas (contorno preenchido, como no ParanáChuva). A densidade está em 1/4 ou 1/2 da resolução da tela:
// a leitura bicúbica (4 amostras) arredonda os contornos e o fwidth suaviza o degrau na largura de 1 px.
const FS_TELA = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_densidade;
uniform int u_n;
uniform float u_lim[8];
uniform vec4 u_cor[8];
out vec4 cor;
float densidade(vec2 uv) {
  vec2 tam = vec2(textureSize(u_densidade, 0));
  vec2 p = uv * tam - 0.5, i = floor(p), f = p - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / tam, b = (i + 1.5 + w3 / g1) / tam;
  return g0.y * (g0.x * texture(u_densidade, vec2(a.x, a.y)).r + g1.x * texture(u_densidade, vec2(b.x, a.y)).r)
       + g1.y * (g0.x * texture(u_densidade, vec2(a.x, b.y)).r + g1.x * texture(u_densidade, vec2(b.x, b.y)).r);
}
void main() {
  float t = densidade(v_uv);
  float l = max(fwidth(t) * 0.7, 1e-5);
  cor = vec4(0.0);
  for (int k = 0; k < u_n; k++) cor = mix(cor, u_cor[k], smoothstep(u_lim[k] - l, u_lim[k] + l, t));
}`;

function compilar(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const prog = gl.createProgram()!;
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const sh = gl.createShader(tipo)!;
    gl.shaderSource(sh, fonte);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'programa');
  return prog;
}

export class CamadaCalor implements CustomLayerInterface {
  id: string;
  type = 'custom' as const;
  renderingMode = '2d' as const;

  private map: MapaML | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private progPontos: WebGLProgram | null = null;
  private progTela: WebGLProgram | null = null;
  private canto: WebGLBuffer | null = null;
  private vaos: (WebGLVertexArrayObject | null)[] = [];
  private bufs: (WebGLBuffer | null)[] = [];
  private qtd: number[] = [];
  private pendentes: (Float32Array | null)[] = [];
  private textura: WebGLTexture | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private tamFbo = [0, 0];
  private meioFloat = false;

  /**
   * @param origem   origem [x, y] em Mercator (0–1) das posições das células (precisão de float32)
   * @param parametros chamado a cada quadro: qual nível, raio, peso máximo e intensidade usar
   */
  constructor(id: string, private origem: [number, number], private faixas: Faixas,
              private parametros: (map: MapaML) => Parametros) {
    this.id = id;
  }

  /** Células de um nível: [x, y, contagem] em sequência; x e y em Mercator relativos à origem. */
  definirNivel(nivel: number, celulas: Float32Array) {
    this.pendentes[nivel] = celulas;
    this.map?.triggerRepaint();
  }

  onAdd(map: MapaML, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    if (!(gl instanceof WebGL2RenderingContext)) throw new Error('O mapa de calor precisa de WebGL2');
    this.map = map;
    this.gl = gl;
    // textura de meia precisão (soma suave das densidades); sem ela, cai para 8 bits como o MapLibre
    this.meioFloat = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.progPontos = compilar(gl, VS_PONTOS, FS_PONTOS);
    this.progTela = compilar(gl, VS_TELA, FS_TELA);
    this.canto = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.canto);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  }

  onRemove(_map: MapaML, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const g = gl as WebGL2RenderingContext;
    this.vaos.forEach((v) => v && g.deleteVertexArray(v));
    this.bufs.forEach((b) => b && g.deleteBuffer(b));
    [this.canto].forEach((b) => b && g.deleteBuffer(b));
    if (this.textura) g.deleteTexture(this.textura);
    if (this.fbo) g.deleteFramebuffer(this.fbo);
    if (this.progPontos) g.deleteProgram(this.progPontos);
    if (this.progTela) g.deleteProgram(this.progTela);
    this.map = null;
    this.gl = null;
  }

  /** Envia para a placa de vídeo as células que chegaram desde o último quadro. */
  private enviarPendentes(gl: WebGL2RenderingContext) {
    this.pendentes.forEach((dados, nivel) => {
      if (!dados) return;
      if (!this.vaos[nivel]) {
        const vao = gl.createVertexArray()!;
        const buf = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        const aCanto = gl.getAttribLocation(this.progPontos!, 'a_canto');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.canto);
        gl.enableVertexAttribArray(aCanto);
        gl.vertexAttribPointer(aCanto, 2, gl.FLOAT, false, 0, 0);
        const aCel = gl.getAttribLocation(this.progPontos!, 'a_cel');
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(aCel);
        gl.vertexAttribPointer(aCel, 3, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(aCel, 1); // um conjunto (x, y, contagem) por quadrado
        gl.bindVertexArray(null);
        this.vaos[nivel] = vao;
        this.bufs[nivel] = buf;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[nivel]);
      gl.bufferData(gl.ARRAY_BUFFER, dados, gl.DYNAMIC_DRAW);
      this.qtd[nivel] = dados.length / 3;
      this.pendentes[nivel] = null;
    });
  }

  private garantirFbo(gl: WebGL2RenderingContext, divisor: number) {
    const w = Math.max(Math.ceil(gl.drawingBufferWidth / divisor), 1), h = Math.max(Math.ceil(gl.drawingBufferHeight / divisor), 1);
    if (this.fbo && this.tamFbo[0] === w && this.tamFbo[1] === h) return;
    if (!this.textura) this.textura = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.textura);
    if (this.meioFloat) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!this.fbo) this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textura, 0);
    this.tamFbo = [w, h];
  }

  // 1º passo (fora da tela): soma os núcleos de todas as células numa textura menor que a tela
  prerender(glBase: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const gl = glBase as WebGL2RenderingContext;
    if (!this.map || !this.progPontos) return;
    this.enviarPendentes(gl);
    const p = this.parametros(this.map);
    this.garantirFbo(gl, p.raio < 30 ? 2 : 4); // núcleo pequeno (cidade inteira) pede mais detalhe
    const anterior = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.tamFbo[0], this.tamFbo[1]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const n = this.qtd[p.nivel] || 0;
    if (n) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // soma das densidades
      gl.useProgram(this.progPontos);
      // matriz principal × deslocamento até a origem, em precisão dupla antes de virar float32
      const m = args.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>;
      const [ox, oy] = this.origem;
      const mat = new Float32Array(16);
      for (let i = 0; i < 16; i++) mat[i] = m[i];
      for (let r = 0; r < 4; r++) mat[12 + r] = m[r] * ox + m[4 + r] * oy + m[12 + r];
      const u = (nome: string) => gl.getUniformLocation(this.progPontos!, nome);
      gl.uniformMatrix4fv(u('u_matriz'), false, mat);
      const canvas = this.map.getCanvas();
      gl.uniform2f(u('u_px'), 2 / canvas.clientWidth, 2 / canvas.clientHeight);
      gl.uniform1f(u('u_raio'), p.raio);
      gl.uniform1f(u('u_intensidade'), p.intensidade);
      gl.uniform1f(u('u_zmax'), p.zmax);
      gl.bindVertexArray(this.vaos[p.nivel]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      gl.bindVertexArray(null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, anterior);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  }

  // 2º passo (na tela): pinta a densidade em faixas de cor
  render(glBase: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = glBase as WebGL2RenderingContext;
    if (!this.progTela || !this.textura) return;
    gl.useProgram(this.progTela);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textura);
    gl.uniform1i(gl.getUniformLocation(this.progTela, 'u_densidade'), 0);
    gl.uniform1i(gl.getUniformLocation(this.progTela, 'u_n'), this.faixas.length);
    gl.uniform1fv(gl.getUniformLocation(this.progTela, 'u_lim'), this.faixas.map(([lim]) => lim));
    // cores pré-multiplicadas pelo alfa, como o MapLibre espera
    gl.uniform4fv(gl.getUniformLocation(this.progTela, 'u_cor'), this.faixas.flatMap(([, [r, g, b, al]]) => [(r / 255) * al, (g / 255) * al, (b / 255) * al, al]));
    const a = gl.getAttribLocation(this.progTela, 'a_canto');
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.canto);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(a);
    gl.activeTexture(gl.TEXTURE0);
  }
}
