export type GL = WebGL2RenderingContext;

export function openContext(canvas: HTMLCanvasElement): GL | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  gl.getExtension('KHR_parallel_shader_compile');
  return gl;
}

type UniformValue = number | readonly number[] | Float32Array;

/** A program that compiles in the background, from the first time somebody asks whether it is ready. */
export class Program {
  private readonly gl: GL;
  private readonly source: [vertex: string, fragment: string];
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private handle!: WebGLProgram;
  private shaders: WebGLShader[] | null = null;
  private uniforms: Map<string, { at: WebGLUniformLocation; type: number }> | null = null;

  constructor(gl: GL, vertex: string, fragment: string) {
    this.gl = gl;
    this.source = [vertex, fragment];
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
  }

  private start() {
    const { gl, source: [vertex, fragment] } = this;
    this.handle = gl.createProgram();
    this.shaders = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ].map(([kind, source]) => {
      const shader = gl.createShader(kind as number)!;
      gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${source}`);
      gl.compileShader(shader);
      gl.attachShader(this.handle, shader);
      return shader;
    });
    gl.linkProgram(this.handle);
  }

  /** True once the driver is done. Asking earlier than that would stall the page. */
  get ready() {
    if (this.uniforms) return true;
    if (!this.shaders) this.start();
    if (this.parallel && !this.gl.getProgramParameter(this.handle, this.parallel.COMPLETION_STATUS_KHR)) return false;
    this.finish();
    return true;
  }

  private finish() {
    if (!this.shaders) this.start();
    const { gl, handle } = this, shaders = this.shaders!;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(handle);
      throw new Error(`Shader failed to build:\n${log}`);
    }
    for (const shader of shaders) gl.deleteShader(shader);
    this.uniforms = new Map();
    const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(handle, i)!;
      this.uniforms.set(info.name.replace('[0]', ''), { at: gl.getUniformLocation(handle, info.name)!, type: info.type });
    }
  }

  use(values: Record<string, UniformValue | WebGLTexture> = {}) {
    if (!this.uniforms) this.finish();
    const { gl } = this;
    gl.useProgram(this.handle);
    let unit = 0;
    for (const [name, value] of Object.entries(values)) {
      const uniform = this.uniforms!.get(name);
      if (!uniform) continue;
      const { at, type } = uniform;
      switch (type) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, value as WebGLTexture);
          gl.uniform1i(at, unit++);
          break;
        case gl.INT:
          gl.uniform1i(at, value as number);
          break;
        case gl.FLOAT:
          if (typeof value === 'number') gl.uniform1f(at, value);
          else gl.uniform1fv(at, value as Float32Array);
          break;
        case gl.FLOAT_VEC2:
          gl.uniform2fv(at, value as Float32Array);
          break;
        case gl.FLOAT_VEC3:
          gl.uniform3fv(at, value as Float32Array);
          break;
        case gl.FLOAT_VEC4:
          gl.uniform4fv(at, value as Float32Array);
          break;
        case gl.FLOAT_MAT4:
          gl.uniformMatrix4fv(at, false, value as Float32Array);
          break;
      }
    }
  }
}

/** Asks every program, because asking is what starts them, and they build side by side. */
export const allReady = (...programs: { ready: boolean }[]) => programs.map((p) => p.ready).every(Boolean);

export interface TextureFormat {
  internal: number;
  format: number;
  type: number;
}

export const FLOAT32: TextureFormat = { internal: 0x8814, format: 0x1908, type: 0x1406 };
export const FLOAT16: TextureFormat = { internal: 0x881a, format: 0x1908, type: 0x140b };

export function texture(gl: GL, width: number, height: number, { internal, format, type }: TextureFormat, smooth = false, data: ArrayBufferView | null = null) {
  const handle = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
  const filter = smooth ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return handle;
}

/** One or more textures drawn to together. */
export class Target {
  readonly width: number;
  readonly height: number;
  readonly textures: WebGLTexture[];
  private readonly gl: GL;
  private readonly handle: WebGLFramebuffer;

  constructor(gl: GL, width: number, height: number, formats: TextureFormat[], smooth = false) {
    this.gl = gl;
    this.width = width;
    this.height = height;
    this.textures = formats.map((format) => texture(gl, width, height, format, smooth));
    this.handle = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    this.textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(this.textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Render target is not supported');
  }

  get texture() {
    return this.textures[0]!;
  }

  bind(clear = false) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    gl.viewport(0, 0, this.width, this.height);
    if (clear) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  dispose() {
    this.gl.deleteFramebuffer(this.handle);
    for (const t of this.textures) this.gl.deleteTexture(t);
  }
}

export const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;
