// A small transparent overlay lets the same cloud banks pass over HTML. Its
// renderer is created on demand and released before the battle loop starts.
function createEntryFog(layer) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer, material, triangle, drawCloud;
  const canvas = document.createElement('canvas');
  let covered = 0, startedAt = null;

  function dispose() {
    material?.dispose();
    triangle?.dispose();
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer = null;
    }
    canvas.remove();
  }

  if (!reduced) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false, stencil: false });
      const scene = new THREE.Scene(), camera = new THREE.Camera();
      triangle = screenTriangle();
      material = fsMat(`
precision highp float;
varying vec2 vUv;
uniform vec3 uFogCol, uFogDeep;
uniform vec2 uWind;
uniform float uCover, uAspect;
${GLSL_BAYER}
${GLSL_CLOUD}
${GLSL_FILMIC}
void main(){
  vec3 color;
  float fog = cloudTransition(vUv, uAspect, uCover, color);
  color = pow(filmic(color + vec3(0.010, 0.016, 0.030)), vec3(1.0 / 2.2));
  gl_FragColor = vec4(color * fog, fog);
}`, {
        uFogCol: { value: new THREE.Vector3(.028, .070, .072) },
        uFogDeep: { value: new THREE.Vector3(.016, .042, .045) },
        uWind: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uCover: { value: 0 },
      });
      const mesh = new THREE.Mesh(triangle, material);
      mesh.frustumCulled = false;
      scene.add(mesh);
      layer.append(canvas);
      const u = material.uniforms, gl = renderer.getContext();
      drawCloud = (cover, time) => {
        if (gl.isContextLost()) { dispose(); drawCloud = null; return false; }
        const width = window.innerWidth, height = window.innerHeight;
        const ratio = Math.min(1, 320 / Math.max(width, height));
        const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
        if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
        u.uWind.value.set(time * .05, time * .021);
        u.uAspect.value = w / h;
        u.uCover.value = cover * FULL_FOG;
        renderer.render(scene, camera);
        return true;
      };
    } catch (error) {
      console.warn('Cloud overlay unavailable', error);
      dispose();
    }
  }

  return {
    animate(to, duration, beforeDraw) {
      layer.hidden = false;
      const from = covered;
      return new Promise((resolve, reject) => {
        let start;
        function frame(now) {
          start ??= now;
          startedAt ??= now;
          const t = reduced ? 1 : Math.min((now - start) / duration, 1);
          covered = lerp(from, to, easeInOut(t));
          try { beforeDraw?.(now); }
          catch (error) { reject(error); return; }
          let drawn = false;
          try { drawn = drawCloud?.(covered, (now - startedAt) / 1000); }
          catch (error) { console.warn('Cloud overlay draw failed', error); dispose(); drawCloud = null; }
          if (!drawn) layer.style.backgroundColor = `rgba(53, 87, 93, ${covered})`;
          if (t < 1) requestAnimationFrame(frame);
          // Make the endpoint visible before switching the DOM or starting work.
          else requestAnimationFrame(resolve);
        }
        requestAnimationFrame(frame);
      });
    },
    finish() {
      dispose();
      layer.hidden = true;
    },
  };
}
