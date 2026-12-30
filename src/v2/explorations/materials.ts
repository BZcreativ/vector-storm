import * as THREE from 'three';
import {ARENA_FRAME_PALETTE, type ArenaSegmentId, PALETTE, type PerfMode} from './palette';

export interface ProceduralShaderUniforms {
  uTime: { value: number };
  uEscalation: { value: number };
  uFramePulse: { value: number };
}

export interface TranslucentSegmentMaterialSet {
  readonly segmentId: ArenaSegmentId;
  readonly hex: number;
  readonly fullShellMat: THREE.MeshPhysicalMaterial;
  readonly perfShellMat: THREE.MeshStandardMaterial;
  readonly coreMat: THREE.MeshStandardMaterial;
  readonly auraMat: THREE.ShaderMaterial;
  readonly collarMat: THREE.MeshStandardMaterial;
}

export interface StormMaterials {
  porcelainMatte: THREE.MeshStandardMaterial;
  porcelainFrame: THREE.MeshStandardMaterial;
  obsidianTrim: THREE.MeshStandardMaterial;
  obsidianStructure: THREE.MeshStandardMaterial;
  brushedMetal: THREE.MeshStandardMaterial;
  deckMaterial: THREE.MeshStandardMaterial;
  amberEmissive: THREE.MeshStandardMaterial;
  amberLineMat: THREE.LineBasicMaterial;
  violetAccentMat: THREE.MeshStandardMaterial;
  voltCoreMat: THREE.MeshBasicMaterial;
  vermilionCoreMat: THREE.MeshBasicMaterial;
  frameMaterials: Record<ArenaSegmentId, TranslucentSegmentMaterialSet>;
  floorSpillMat: THREE.ShaderMaterial;
  sharedUniforms: ProceduralShaderUniforms;
  createFresnelMaterial: (options: {
    baseColor: number;
    rimColor?: number;
    opacity: number;
    fresnelPower?: number;
    side?: THREE.Side;
    additive?: boolean;
    rippleStrength?: number;
  }) => THREE.ShaderMaterial;
  applyPerfMode: (mode: PerfMode) => void;
  dispose: () => void;
}

function createSeededNoiseCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural PMREM studio: large warm Porcelain softbox overhead and slightly
 * behind the camera so Porcelain edges and Obsidian bevels read crisply in a
 * bright convention hall without fake neon bloom.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x05070c);

  const softboxGeo = new THREE.PlaneGeometry(1, 1);

  // Main overhead-rear warm Porcelain softbox (positioned +Z / +Y behind camera)
  const keyCard = new THREE.Mesh(
    softboxGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff4e6).multiplyScalar(7), side: THREE.DoubleSide }),
  );
  keyCard.scale.set(24, 2.2, 1);
  keyCard.position.set(-4, 14, 12);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  // Secondary Mineral Violet cool architectural side fill (-X)
  const fillCard = new THREE.Mesh(
    softboxGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7a4dff).multiplyScalar(6), side: THREE.DoubleSide }),
  );
  fillCard.scale.set(16, 3, 1);
  fillCard.position.set(-16, 6, -4);
  fillCard.lookAt(0, 0, 0);
  envScene.add(fillCard);

  // Warm crisp Porcelain edge rim card (+X / -Z) to pick out far slab/gimbal chamfers
  const rimCard = new THREE.Mesh(
    softboxGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x35d8ff).multiplyScalar(6), side: THREE.DoubleSide }),
  );
  rimCard.scale.set(18, 2.4, 1);
  rimCard.position.set(14, 5, -14);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  // Broad overhead panel: what upward-facing metal reflects from the gameplay camera
  const topCard = new THREE.Mesh(
    softboxGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fa6d8).multiplyScalar(0.9), side: THREE.DoubleSide }),
  );
  topCard.scale.set(34, 9, 1);
  topCard.position.set(0, 16, -13);
  topCard.lookAt(0, 0, 0);
  envScene.add(topCard);

  const envRT = pmrem.fromScene(envScene, 0.04);
  softboxGeo.dispose();
  envScene.traverse(obj => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
  pmrem.dispose();
  return envRT.texture;
}

export function createStormMaterials(): StormMaterials {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (tex: THREE.CanvasTexture) => {
    textures.push(tex);
    return tex;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Subtle deterministic ceramic micro-grain bump
  const ceramicBump = trackTex(
    createSeededNoiseCanvas(256, (ctx, s) => {
      const img = ctx.createImageData(s, s);
      let seed = 1337;
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const v = 120 + ((seed >>> 24) & 0x1f);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }),
  );
  ceramicBump.repeat.set(6, 6);

  // Directional brushed metal map
  const brushedBump = trackTex(
    createSeededNoiseCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      let seed = 4242;
      for (let y = 0; y < s; y++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const shade = 110 + ((seed >>> 24) & 0x2f);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(0, y, s, 1);
      }
    }),
  );
  brushedBump.repeat.set(4, 4);

  const drawDeckGrid = (
    ctx: CanvasRenderingContext2D,
    s: number,
    divisions: number,
    strokeStyle: string,
    lineWidth: number,
  ) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    for (let i = 1; i < divisions; i++) {
      const p = (i / divisions) * s;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
  };

  // Calibrated Obsidian deck diffuse + subtle near-sheen roughness map (5x5 AI Director grid + vernier ticks)
  const deckAlbedo = trackTex(
    createSeededNoiseCanvas(1024, (ctx, s) => {
      // Base Obsidian luminance kept >= ~0.07 (#171D26 -> #1D2532 slight near gradient)
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#141922');
      grad.addColorStop(0.55, '#181F2A');
      grad.addColorStop(1, '#1E2735');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Fine 20x20 minor calibration hairlines
      drawDeckGrid(ctx, s, 20, 'rgba(232, 227, 216, 0.045)', 1);

      // 5x5 AI Director major sector lines
      drawDeckGrid(ctx, s, 5, 'rgba(169, 155, 203, 0.16)', 2);

      // Precision crosshairs at 5x5 intersections
      ctx.strokeStyle = 'rgba(232, 227, 216, 0.28)';
      ctx.lineWidth = 1.5;
      for (let ix = 1; ix < 5; ix++) {
        for (let iy = 1; iy < 5; iy++) {
          const cx = (ix / 5) * s;
          const cy = (iy / 5) * s;
          ctx.beginPath();
          ctx.moveTo(cx - 10, cy);
          ctx.lineTo(cx + 10, cy);
          ctx.moveTo(cx, cy - 10);
          ctx.lineTo(cx, cy + 10);
          ctx.stroke();
        }
      }

      // Subtle center datum circle
      ctx.strokeStyle = 'rgba(169, 155, 203, 0.20)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.5, s * 0.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.5, s * 0.36, 0, Math.PI * 2);
      ctx.stroke();

      // Perimeter calibration ruler ticks just inside boundary
      ctx.strokeStyle = 'rgba(232, 227, 216, 0.25)';
      ctx.lineWidth = 1.5;
      for (let t = 0; t <= 40; t++) {
        const pos = (t / 40) * s;
        const len = t % 4 === 0 ? 14 : 6;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, len);
        ctx.moveTo(pos, s);
        ctx.lineTo(pos, s - len);
        ctx.moveTo(0, pos);
        ctx.lineTo(len, pos);
        ctx.moveTo(s, pos);
        ctx.lineTo(s - len, pos);
        ctx.stroke();
      }
    }),
  );
  deckAlbedo.colorSpace = THREE.SRGBColorSpace;
  deckAlbedo.wrapS = THREE.ClampToEdgeWrapping;
  deckAlbedo.wrapT = THREE.ClampToEdgeWrapping;

  // Faint near-half sheen roughness map for deck contrast
  const deckRoughness = trackTex(
    createSeededNoiseCanvas(512, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#999999'); // rougher far edge
      grad.addColorStop(1, '#7a7a7a'); // slightly satin near half
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    }),
  );
  deckRoughness.wrapS = THREE.ClampToEdgeWrapping;
  deckRoughness.wrapT = THREE.ClampToEdgeWrapping;

  const porcelainMatte = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8d95a6,
      roughness: 0.34,
      metalness: 0.9,
      bumpMap: ceramicBump,
      bumpScale: 0.015,
    }),
  );

  const porcelainFrame = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb4bccb,
      roughness: 0.26,
      metalness: 1.0,
      emissive: 0x0c1018,
      emissiveIntensity: 0.35,
      bumpMap: ceramicBump,
      bumpScale: 0.01,
    }),
  );

  const obsidianTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: PALETTE.OBSIDIAN,
      roughness: 0.65,
      metalness: 0.18,
    }),
  );

  const obsidianStructure = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141a24,
      roughness: 0.36,
      metalness: 0.75,
      bumpMap: ceramicBump,
      bumpScale: 0.02,
    }),
  );

  const brushedMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: PALETTE.BRUSHED_METAL,
      roughness: 0.32,
      metalness: 0.86,
      bumpMap: brushedBump,
      bumpScale: 0.02,
    }),
  );

  const deckMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      map: deckAlbedo,
      roughness: 0.5,
      roughnessMap: deckRoughness,
      metalness: 0.3,
      envMapIntensity: 0.4,
    }),
  );

  const amberEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: PALETTE.AMBER,
      emissive: PALETTE.AMBER,
      emissiveIntensity: 0.95,
      roughness: 0.35,
      metalness: 0.2,
    }),
  );

  const amberLineMat = trackMat(
    new THREE.LineBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.72,
    }),
  );

  const violetAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: PALETTE.MINERAL_VIOLET,
      emissive: PALETTE.MINERAL_VIOLET,
      emissiveIntensity: 1.5,
      roughness: 0.3,
      metalness: 0.28,
    }),
  );

  // Unlit crisp Volt Lime & Vermilion focal materials (~1.15-1.25 brightness hold without neon wash)
  const voltCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.VOLT_LIME).multiplyScalar(1.18),
      toneMapped: false,
    }),
  );

  const vermilionCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.VERMILION).multiplyScalar(1.2),
      toneMapped: false,
    }),
  );

  const sharedUniforms: ProceduralShaderUniforms = {
    uTime: { value: 0 },
    uEscalation: { value: 0 },
    uFramePulse: { value: 0 },
  };

  interface SegmentShaderTuning {
    edgeGlow: number;
    rimGlow: number;
    absorb: number;
    bodyAlpha: number;
    rimAlpha: number;
    coreEmissive: number;
    auraOpacity: number;
  }

  const SEGMENT_TUNING: Record<ArenaSegmentId, SegmentShaderTuning> = {
    // Keep Top Red restrained under ACES so #FF654E hazards stay hotter & visually separate
    topRed: {
      edgeGlow: 0.92,
      rimGlow: 0.56,
      absorb: 1.85,
      bodyAlpha: 0.38,
      rimAlpha: 0.88,
      coreEmissive: 0.20,
      auraOpacity: 0.22,
    },
    leftViolet: {
      edgeGlow: 1.18,
      rimGlow: 0.78,
      absorb: 1.55,
      bodyAlpha: 0.36,
      rimAlpha: 0.90,
      coreEmissive: 0.24,
      auraOpacity: 0.28,
    },
    rightTeal: {
      edgeGlow: 1.12,
      rimGlow: 0.74,
      absorb: 1.60,
      bodyAlpha: 0.36,
      rimAlpha: 0.90,
      coreEmissive: 0.22,
      auraOpacity: 0.26,
    },
    bottomBlue: {
      edgeGlow: 1.24,
      rimGlow: 0.82,
      absorb: 1.50,
      bodyAlpha: 0.38,
      rimAlpha: 0.92,
      coreEmissive: 0.26,
      auraOpacity: 0.28,
    },
    outerLeftGreen: {
      edgeGlow: 1.18,
      rimGlow: 0.80,
      absorb: 1.55,
      bodyAlpha: 0.36,
      rimAlpha: 0.90,
      coreEmissive: 0.24,
      auraOpacity: 0.28,
    },
    outerRightAmber: {
      edgeGlow: 1.16,
      rimGlow: 1.05,
      absorb: 0.95,
      bodyAlpha: 0.38,
      rimAlpha: 0.90,
      coreEmissive: 0.34,
      auraOpacity: 0.40,
    },
  };

  const attachMineralShader = <T extends THREE.MeshStandardMaterial>(
    mat: T,
    hex: number,
    tuning: SegmentShaderTuning,
    pulseScale: number,
    cacheKey: string,
    isPerfVariant: boolean,
  ): T => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = shader => {
      shader.uniforms.uMineralTint = { value: new THREE.Color(hex) };
      shader.uniforms.uMineralTime = sharedUniforms.uTime;
      shader.uniforms.uFramePulse = sharedUniforms.uFramePulse;
      shader.uniforms.uPulseScale = { value: pulseScale };
      shader.uniforms.uMineralAbsorb = { value: tuning.absorb };
      shader.uniforms.uEdgeGlow = { value: isPerfVariant ? tuning.edgeGlow * 0.86 : tuning.edgeGlow };
      shader.uniforms.uRimGlow = { value: isPerfVariant ? tuning.rimGlow * 0.82 : tuning.rimGlow };
      shader.uniforms.uBodyAlpha = { value: tuning.bodyAlpha };
      shader.uniforms.uRimAlpha = { value: tuning.rimAlpha };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute float aEdge;
          varying float vEdge;
          varying vec3 vMineralWorldPos;
          `,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vEdge = aEdge;
          vMineralWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform vec3 uMineralTint;
          uniform float uMineralTime;
          uniform float uFramePulse;
          uniform float uPulseScale;
          uniform float uMineralAbsorb;
          uniform float uEdgeGlow;
          uniform float uRimGlow;
          uniform float uBodyAlpha;
          uniform float uRimAlpha;
          varying float vEdge;
          varying vec3 vMineralWorldPos;
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          float ndotv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
          float opticalDepth = clamp(1.0 / max(ndotv, 0.20), 1.0, 3.8);
          vec3 deepMineral = uMineralTint * exp(-uMineralAbsorb * (opticalDepth - 0.50) * vec3(0.46, 0.48, 0.44));
          float backShade = gl_FrontFacing ? 1.0 : 0.58;
          // Keep diffuse low so overhead key light doesn't chalk out translucent crystal
          diffuseColor.rgb = deepMineral * 0.10 * backShade;

          float caustic = 0.5 + 0.5 * sin((vMineralWorldPos.x * 0.55 + vMineralWorldPos.z * 0.48) - uMineralTime * 0.42);
          float edgeMask = clamp(vEdge, 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 3.4);

          vec3 crispAccent = vec3(0.98, 0.97, 0.95);
          vec3 edgeHighlight = mix(uMineralTint, crispAccent, edgeMask * 0.10 + fresnel * 0.10);
          float interiorBand = (1.0 - edgeMask) * (0.10 + 0.10 * caustic) * uEdgeGlow;
          float pulseGain = 1.0 + uFramePulse * uPulseScale;
          totalEmissiveRadiance = (deepMineral * interiorBand + edgeHighlight * (edgeMask * uEdgeGlow + fresnel * uRimGlow) * pulseGain) * (gl_FrontFacing ? 1.0 : 0.48);

          diffuseColor.a = clamp(mix(uBodyAlpha, uRimAlpha, max(fresnel * 0.92, edgeMask * 0.6)), 0.26, 0.95);
          `,
        );
    };
    return mat;
  };

  const createTranslucentSegmentSet = (segmentId: ArenaSegmentId): TranslucentSegmentMaterialSet => {
    const hex = ARENA_FRAME_PALETTE[segmentId];
    const tuning = SEGMENT_TUNING[segmentId];
    const pulseScale = segmentId === 'topRed' ? 0.42 : 1.0;

    const fullShellMat = trackMat(
      attachMineralShader(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(hex),
          emissive: new THREE.Color(hex),
          emissiveIntensity: 1.0,
          roughness: 0.09,
          metalness: 0.04,
          ior: 1.48,
          reflectivity: 0.9,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.55,
          transmission: 0,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: true,
        }),
        hex,
        tuning,
        pulseScale,
        'translucent-mineral-full-v1',
        false,
      ),
    );

    const perfShellMat = trackMat(
      attachMineralShader(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          emissive: new THREE.Color(hex),
          emissiveIntensity: 1.0,
          roughness: 0.24,
          metalness: 0.08,
          envMapIntensity: 0.62,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          forceSinglePass: true,
          toneMapped: true,
        }),
        hex,
        tuning,
        pulseScale,
        'translucent-mineral-perf-v1',
        true,
      ),
    );

    const coreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex).multiplyScalar(0.14),
        emissive: new THREE.Color(hex),
        emissiveIntensity: tuning.coreEmissive * 12,
        roughness: 0.22,
        metalness: 0.65,
        envMapIntensity: 0.85,
      }),
    );

    const auraMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        toneMapped: true,
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uOpacity: { value: tuning.auraOpacity },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;
          uniform vec3 uColor;
          uniform float uOpacity;
          void main() {
            float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
            float softGlow = pow(ndotv, 2.0);
            gl_FragColor = vec4(uColor * softGlow * uOpacity * 1.15, softGlow * uOpacity);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    );

    return {
      segmentId,
      hex,
      fullShellMat,
      perfShellMat,
      coreMat,
      auraMat,
      collarMat: brushedMetal,
    };
  };

  const frameMaterials: Record<ArenaSegmentId, TranslucentSegmentMaterialSet> = {
    topRed: createTranslucentSegmentSet('topRed'),
    leftViolet: createTranslucentSegmentSet('leftViolet'),
    rightTeal: createTranslucentSegmentSet('rightTeal'),
    bottomBlue: createTranslucentSegmentSet('bottomBlue'),
    outerLeftGreen: createTranslucentSegmentSet('outerLeftGreen'),
    outerRightAmber: createTranslucentSegmentSet('outerRightAmber'),
  };

  const floorSpillMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: true,
      uniforms: {
        uTopRed: { value: new THREE.Color(ARENA_FRAME_PALETTE.topRed) },
        uBotBlue: { value: new THREE.Color(ARENA_FRAME_PALETTE.bottomBlue) },
        uLeftViolet: { value: new THREE.Color(ARENA_FRAME_PALETTE.leftViolet) },
        uRightTeal: { value: new THREE.Color(ARENA_FRAME_PALETTE.rightTeal) },
        uIntensityScale: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        uniform vec3 uTopRed;
        uniform vec3 uBotBlue;
        uniform vec3 uLeftViolet;
        uniform vec3 uRightTeal;
        uniform float uIntensityScale;

        void main() {
          float x = vWorldPos.x;
          float z = vWorldPos.z;

          float dTop = max(0.0, z + 10.0);
          float dBot = max(0.0, 10.0 - z);
          float dLeft = max(0.0, x + 10.0);
          float dRight = max(0.0, 10.0 - x);

          float taperX = smoothstep(0.0, 1.35, 10.0 - abs(x));
          float taperZ = smoothstep(0.0, 1.35, 10.0 - abs(z));

          // Halve Top Red floor spill so hazards near -Z stay razor-clear
          float wTop = exp(-dTop / 1.05) * taperX * 0.20;
          float wBot = exp(-dBot / 1.05) * taperX * 0.42;
          float wLeft = exp(-dLeft / 1.05) * taperZ * 0.42;
          float wRight = exp(-dRight / 1.05) * taperZ * 0.42;

          vec3 col = (uTopRed * wTop + uBotBlue * wBot + uLeftViolet * wLeft + uRightTeal * wRight) * uIntensityScale;
          float alpha = clamp((wTop + wBot + wLeft + wRight) * uIntensityScale, 0.0, 0.48);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );

  const fresnelShaders: THREE.ShaderMaterial[] = [];

  const createFresnelMaterial: StormMaterials['createFresnelMaterial'] = ({
    baseColor,
    rimColor = PALETTE.PORCELAIN,
    opacity,
    fresnelPower = 3.0,
    side = THREE.DoubleSide,
    additive = false,
    rippleStrength = 0.0,
  }) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uEscalation: sharedUniforms.uEscalation,
        uBaseColor: { value: new THREE.Color(baseColor) },
        uRimColor: { value: new THREE.Color(rimColor) },
        uOpacity: { value: opacity },
        uPower: { value: fresnelPower },
        uRipple: { value: rippleStrength },
        uPerfFlat: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;
        uniform float uTime;
        uniform float uEscalation;
        uniform float uRipple;

        void main() {
          vUv = uv;
          vec3 pos = position;
          if (uRipple > 0.0001) {
            float wave = sin(pos.x * 0.45 + uTime * (1.8 + uEscalation * 2.4))
                       * cos(pos.y * 0.45 - uTime * (1.4 + uEscalation * 2.0));
            pos.z += wave * uRipple * (0.45 + uEscalation * 0.85);
          }
          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;
        uniform vec3 uBaseColor;
        uniform vec3 uRimColor;
        uniform float uOpacity;
        uniform float uPower;
        uniform float uTime;
        uniform float uEscalation;
        uniform float uPerfFlat;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(vViewDir);
          float ndotv = abs(dot(N, V));
          float fresnel = mix(pow(1.0 - ndotv, uPower), 0.35, uPerfFlat);

          // Fine woven loom grid lines in UV space for mineral membrane texture
          float weaveX = smoothstep(0.95, 0.99, abs(sin(vUv.x * 3.14159 * 16.0)));
          float weaveY = smoothstep(0.95, 0.99, abs(sin(vUv.y * 3.14159 * 16.0)));
          float weave = max(weaveX, weaveY) * (0.28 + 0.12 * uEscalation) * (1.0 - uPerfFlat);

          // Mix rim toward Porcelain (hot ceramic white, never muddy neon)
          vec3 col = mix(uBaseColor, uRimColor, clamp(fresnel * 0.85 + weave * 0.65, 0.0, 1.0));
          float alpha = clamp(uOpacity * (0.26 + fresnel * 0.92 + weave * 0.35), 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    fresnelShaders.push(mat);
    materials.push(mat);
    return mat;
  };

  const applyPerfMode = (mode: PerfMode) => {
    const flat = mode === 'perf' ? 1.0 : 0.0;
    for (const shader of fresnelShaders) {
      if (shader.uniforms.uPerfFlat) {
        shader.uniforms.uPerfFlat.value = flat;
      }
    }
    floorSpillMat.uniforms.uIntensityScale.value = mode === 'perf' ? 0.65 : 1.0;
    porcelainFrame.emissiveIntensity = mode === 'perf' ? 0.55 : 0.35;
  };

  const dispose = () => {
    for (const t of textures) t.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    porcelainMatte,
    porcelainFrame,
    obsidianTrim,
    obsidianStructure,
    brushedMetal,
    deckMaterial,
    amberEmissive,
    amberLineMat,
    violetAccentMat,
    voltCoreMat,
    vermilionCoreMat,
    frameMaterials,
    floorSpillMat,
    sharedUniforms,
    createFresnelMaterial,
    applyPerfMode,
    dispose,
  };
}
