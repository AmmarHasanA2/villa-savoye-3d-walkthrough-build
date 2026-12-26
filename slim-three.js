// Build-time slimming for three.js. Behaviour is unchanged; only bytes that never run are removed.
//  1. resolve `three` to its ES source, so unused classes can be dropped
//  2. strip comments and indentation from GLSL (npm ships it unminified)
//  3. leave out shader programs for material types this project does not use, and the WebXR session manager
import { fileURLToPath } from 'node:url';

const UNUSED = /ShaderLib\/(meshlambert|meshphong|meshtoon|meshmatcap|points|linedashed|sprite|meshnormal|distance)\.glsl\.js$/;
// Optional shader features this project never switches on. Each is guarded by a #define that stays unset.
const UNUSED_CHUNK = /ShaderChunk\/(transmission_|lightprobes_|iridescence_|lights_phong_|lights_lambert_|lights_toon_|batching_|alphahash_|morph|skin|gradientmap_|lightmap_|displacementmap_|clearcoat_)\w*\.glsl\.js$/;
const glsl = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  .map((l) => (l.startsWith('#') ? l : l.replace(/\s+/g, ' ').replace(/ ?([=+*,;(){}<>/?:&|-]) ?/g, '$1'))).join('\n');

export function slimThree() {
  return {
    name: 'slim-three', enforce: 'pre',
    config: () => ({ resolve: { alias: [
      { find: /^three$/, replacement: fileURLToPath(new URL('./node_modules/three/src/Three.js', import.meta.url)) },
      { find: /^three-mesh-bvh$/, replacement: fileURLToPath(new URL('./node_modules/three-mesh-bvh/src/core/MeshBVH.js', import.meta.url)) }] } }),
    transform(code, id) {
      const f = id.split('?')[0].replaceAll('\\', '/');
      if (!f.includes('/three/src/renderers/')) return null;
      if (UNUSED.test(f)) return { code: "export const vertex = '';\nexport const fragment = '';\n", map: null };
      if (UNUSED_CHUNK.test(f)) return { code: "export default '';\n", map: null };
      if (f.endsWith('/webxr/WebXRManager.js')) return { code: `import { EventDispatcher } from '../../core/EventDispatcher.js';
        class WebXRManager extends EventDispatcher { constructor() { super(); this.cameraAutoUpdate = false; this.enabled = false; this.isPresenting = false; }
          getDepthSensingMesh() { return null; } hasDepthSensing() { return false; } getEnvironmentBlendMode() {} getCamera() { return null; } getSession() { return null; } setAnimationLoop() {} dispose() {} }
        export { WebXRManager };`, map: null };
      if (f.includes('/shaders/')) return { code: code.replace(/\/\* glsl \*\/\s*`([^`]*)`/g, (_, s) => '`' + glsl(s) + '`'), map: null };
      return null;
    },
  };
}
