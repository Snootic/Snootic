let active = null;

export function mountPano(canvas) {
  if (!canvas || active?.canvas === canvas) return;
  if (active) disposePano(active.canvas);
  const mount = { canvas, dispose: () => {} };
  active = mount;
  import("three")
    .then((THREE) => {
      if (active !== mount) return;
      if (!canvas.isConnected) {
        active = null;
        return;
      }
      const dispose = run(THREE, canvas, mount);
      if (dispose) mount.dispose = dispose;
      else active = null;
    })
    .catch(() => {
      if (active === mount) active = null;
    });
}

export function disposePano(canvas) {
  if (active?.canvas !== canvas) return;
  active.dispose();
  active = null;
}

function run(THREE, canvas, mount) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch {
    return;
  }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a0a0a, 18, 50);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 160);
  camera.position.set(0, 7.4, 24);
  camera.lookAt(0, 1.1, 0);

  scene.add(new THREE.AmbientLight(0xf0ebe5, 0.45));
  const key = new THREE.DirectionalLight(0xf8fafc, 0.85);
  key.position.set(6, 13, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x72a47c, 0.45);
  rim.position.set(-8, 5, -7);
  scene.add(rim);
  const accentLight = new THREE.DirectionalLight(0xd94a63, 0.35);
  accentLight.position.set(9, 4, -9);
  scene.add(accentLight);

  const N = 26;
  const hash = (a, b) => {
    const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };

  const uniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
  };

  const geo = new THREE.BoxGeometry(0.92, 1, 0.92);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPulse = uniforms.uPulse;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uPulse;\n` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float wave = sin(uTime * 0.75 + instPos.x * 0.42 + instPos.z * 0.38) * 0.16;
          float spike = uPulse * 0.35 * sin(instPos.x * 1.3 - instPos.z * 1.1 + uTime * 8.0);
          transformed.y *= max(0.25, 1.0 + (wave + spike) * step(0.05, position.y));
        #endif`
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, N * N);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const dark0 = new THREE.Color(0x161412);
  const dark1 = new THREE.Color(0x3a332b);
  const crimson = new THREE.Color(0xd94a63);
  const green = new THREE.Color(0x72a47c);
  const col = new THREE.Color();

  let i = 0;
  for (let x = 0; x < N; x++) {
    for (let z = 0; z < N; z++) {
      const a = hash(x, z);
      const b = hash(z * 1.7 + 5, x * 0.9 + 3);
      const t = (a + b) * 0.5;
      const h = 0.4 + Math.pow(t, 2.7) * 4.8;
      pos.set(x - (N - 1) / 2, 0, z - (N - 1) / 2);
      scl.set(1, h, 1);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(i, m);

      if (t > 0.955) col.copy(crimson).lerp(dark0, 0.1);
      else if (t > 0.905) col.copy(green).lerp(dark0, 0.18);
      else col.copy(dark0).lerp(dark1, Math.min(1, h / 4));
      mesh.setColorAt(i, col);
      i++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.position.y = -2.8;
  scene.add(mesh);

  let composer = null;
  let crtPass = null;

  const renderScene = () => {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  // Load post-processing asynchronously so WebGL fallback and test VMs remain clean.
  Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/UnrealBloomPass.js"),
    import("three/addons/postprocessing/ShaderPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
  ])
    .then(([ec, rp, ub, sp, op]) => {
      if (active !== mount || !canvas.isConnected) return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const nextComposer = new ec.EffectComposer(renderer);
      nextComposer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      nextComposer.addPass(new rp.RenderPass(scene, camera));
      nextComposer.addPass(
        new ub.UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.35, 0.76)
      );
      const pass = new sp.ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uTime: uniforms.uTime,
          uPulse: uniforms.uPulse,
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uTime;
          uniform float uPulse;
          varying vec2 vUv;

          float rand(vec2 co) {
            return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
          }

          void main() {
            float shift = uPulse * 0.0045;
            vec4 r = texture2D(tDiffuse, vUv + vec2(shift, 0.0));
            vec4 g = texture2D(tDiffuse, vUv);
            vec4 b = texture2D(tDiffuse, vUv - vec2(shift, 0.0));
            vec3 col = vec3(r.r, g.g, b.b);

            float scan = sin(vUv.y * 620.0 + uTime * 2.0) * 0.025;
            float grain = (rand(vUv + fract(uTime * 0.13)) - 0.5) * 0.045;
            float vig = smoothstep(1.15, 0.35, length(vUv - 0.5));
            col = (col + grain - scan) * mix(0.65, 1.0, vig);
            gl_FragColor = vec4(col, g.a);
          }
        `,
      });
      nextComposer.addPass(pass);
      nextComposer.addPass(new op.OutputPass());
      nextComposer.setSize(w, h);
      composer = nextComposer;
      crtPass = pass;
      if (reduced.matches && !document.hidden) renderScene();
    })
    .catch(() => {
      // Fall back to direct renderer.render(scene, camera)
    });

  const resize = () => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
    if (reduced.matches && !document.hidden) renderScene();
  };
  resize();
  window.addEventListener("resize", resize, { passive: true });

  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  let angle = 0.22;
  let lastInteraction = -Infinity;
  let previousFrame = null;
  let raf = 0;

  const frame = (now) => {
    const previous = previousFrame ?? now;
    previousFrame = now;
    const dt = Math.max(0, (now - previous) / 1000);

    const elapsed = Math.max(0, now - Math.max(previous, lastInteraction + 300)) / 1000;
    if (!reduced.matches) {
      angle += elapsed * ((Math.PI * 2) / 120);
      uniforms.uTime.value += dt;
      uniforms.uPulse.value = Math.max(0, uniforms.uPulse.value - dt * 1.9);
    }
    const blend = reduced.matches ? 1 : 1 - Math.exp(-(now - previous) / 470);
    px += (tx - px) * blend;
    py += (ty - py) * blend;
    mesh.rotation.y = angle + px * 0.06;
    camera.position.y = 7.4 - py * 0.7;
    camera.lookAt(0, 1.1, 0);
    renderScene();
  };
  const loop = (now) => {
    frame(now);
    raf = requestAnimationFrame(loop);
  };

  const play = () => {
    if (raf) return;
    previousFrame = null;
    if (reduced.matches) {
      frame(performance.now());
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  const pause = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const pointermove = (event) => {
    tx = (event.clientX / (window.innerWidth || 1)) * 2 - 1;
    ty = (event.clientY / (window.innerHeight || 1)) * 2 - 1;
    lastInteraction = performance.now();
    if (reduced.matches && !document.hidden) frame(lastInteraction);
  };
  const onPlotPulse = () => {
    if (!reduced.matches) uniforms.uPulse.value = 1;
  };
  window.addEventListener("pointermove", pointermove, { passive: true });
  window.addEventListener("snootic:plot", onPlotPulse);

  if (!document.hidden) play();
  const visibility = () => (document.hidden ? pause() : play());
  const motion = () => {
    pause();
    if (!document.hidden) play();
  };
  document.addEventListener("visibilitychange", visibility);
  reduced.addEventListener("change", motion);
  return () => {
    pause();
    window.removeEventListener("pointermove", pointermove);
    window.removeEventListener("snootic:plot", onPlotPulse);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", visibility);
    reduced.removeEventListener("change", motion);
    if (composer) composer.dispose();
    if (crtPass?.dispose) crtPass.dispose();
    mesh.dispose();
    geo.dispose();
    mat.dispose();
    renderer.dispose();
  };
}
