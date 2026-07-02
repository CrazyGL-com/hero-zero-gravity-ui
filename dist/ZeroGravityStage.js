import { jsx as _jsx } from "react/jsx-runtime";
import * as React from 'react';
import * as THREE from 'three';
import { useHeroAnimationFrame, useHeroAssetGate } from '@crazygl/core';
const SCREEN_COUNT = 5;
// Default texture aspect (H/W) while a screenshot is still loading.
// 16:9 ⇒ H/W = 1/1.78 ≈ 0.5618.
const DEFAULT_ASPECT_HW = 1 / 1.78;
// Internal-only multiplier applied to every visible plane (main, secondaries,
// shadows, bloom). User-facing slider values stay the same; the rendered
// geometry is simply this many times larger in world units. Position offsets
// (layout XYZ) are intentionally NOT scaled by this — overlap is desired.
const BASE_SCREEN_SCALE = 2.0;
const LAYOUTS = [
    // Main — slight inward tilt for personality, but mostly facing camera.
    { x: 0.00, y: 0.00, z: 0.0, tiltY: 0.00, tiltX: 0.00, phase: 0.0 },
    // Upper-left mid
    { x: -2.10, y: 0.95, z: -1.8, tiltY: 0.22, tiltX: -0.05, phase: 0.7 },
    // Upper-right mid
    { x: 2.00, y: 0.75, z: -1.5, tiltY: -0.18, tiltX: -0.04, phase: 1.4 },
    // Lower-left far
    { x: -1.85, y: -1.05, z: -2.2, tiltY: 0.16, tiltX: 0.06, phase: 2.1 },
    // Lower-right mid
    { x: 2.20, y: -0.85, z: -1.7, tiltY: -0.22, tiltX: 0.05, phase: 2.8 },
];
/* ------------------------------------------------------------------------
   Gaussian radial canvas texture used for both shadow planes (dark-to-
   transparent) and the chromatic bloom plane (color-to-transparent).
   ------------------------------------------------------------------------ */
function makeRadialTexture(coreRGBA, edgeRGBA) {
    const W = 256;
    const H = 256;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    const cx = W / 2;
    const cy = H / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.5);
    g.addColorStop(0.0, coreRGBA);
    g.addColorStop(0.55, coreRGBA.replace(/, ?[\d.]+\)/, ', 0.35)'));
    g.addColorStop(1.0, edgeRGBA);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return cv;
}
function easeExp(delta, k) {
    return 1 - Math.exp(-Math.max(0.001, delta) * k);
}
/* ------------------------------------------------------------------------
   Apply per-screen aspect to its plane geometry, the shadow geometry,
   and the mesh offsets. World width = scale, world height = scale * aspectHW.
   ------------------------------------------------------------------------ */
function applyScreenAspect(s) {
    const w = s.scale * BASE_SCREEN_SCALE;
    const h = s.scale * BASE_SCREEN_SCALE * s.aspectHW;
    const newGeom = new THREE.PlaneGeometry(w, h, 1, 1);
    s.mesh.geometry.dispose();
    s.mesh.geometry = newGeom;
    s.geom = newGeom;
    // Shadow plane — slightly larger than the screen, sits a hair below the screen's bottom edge
    // and lies flat (rotated around X to face up). Tracks the screen's Y via shadow.position.y.
    const shGeom = new THREE.PlaneGeometry(w * 1.6, h * 1.6, 1, 1);
    s.shadow.geometry.dispose();
    s.shadow.geometry = shGeom;
    // Position the shadow just below the bottom edge of the screen.
    s.shadow.position.set(0, -h / 2 - 0.12, -0.02);
    s.shadow.rotation.set(-Math.PI / 2, 0, 0);
}
export default function ZeroGravityStage(props) {
    const { rootRef, size, input, reducedMotion, screenshots, mainEmissive, secondaryEmissive, mainScale, secondaryScale, secondarySpread, groupOffsetX, groupOffsetY, parallaxStrength, breathingStrength, fogDensity, fogColor, bloomColor, bloomStrength, ambientParticles, transparent, } = props;
    const canvasRef = React.useRef(null);
    const [sceneEpoch, setSceneEpoch] = React.useState(0);
    const rendererRef = React.useRef(null);
    const sceneRef = React.useRef(null);
    const cameraRef = React.useRef(null);
    const groupRef = React.useRef(null);
    const screensRef = React.useRef([]);
    const screenTexturesRef = React.useRef([]);
    const screenAspectsRef = React.useRef([]);
    const shadowTexRef = React.useRef(null);
    const bloomMeshRef = React.useRef(null);
    const bloomMatRef = React.useRef(null);
    const particlesRef = React.useRef(null);
    const particleGeomRef = React.useRef(null);
    const particleBasePosRef = React.useRef(null);
    const fogRef = React.useRef(null);
    const yawRef = React.useRef(0);
    const pitchRef = React.useRef(0);
    const elapsedRef = React.useRef(0);
    const camDistRef = React.useRef(5.0);
    // One-time renderer + scene + lights + shadow texture.
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            premultipliedAlpha: false,
            powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.setClearColor(0x000000, 0);
        rendererRef.current = renderer;
        const scene = new THREE.Scene();
        scene.background = null;
        sceneRef.current = scene;
        // FogExp2 — sells space depth. Color/density set live in another effect.
        const fog = new THREE.FogExp2(new THREE.Color('#02040c'), 0.08);
        scene.fog = fog;
        fogRef.current = fog;
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
        camera.position.set(0, 0, camDistRef.current);
        camera.lookAt(0, 0, 0);
        cameraRef.current = camera;
        // Soft hemispheric ambient + a cool key — screens are largely emissive
        // so light here is mostly for the off-axis non-emissive rim feel.
        const hemi = new THREE.HemisphereLight(0xb8c8e8, 0x080a14, 0.55);
        scene.add(hemi);
        const key = new THREE.DirectionalLight(0xffffff, 0.5);
        key.position.set(1.2, 1.5, 3.0);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0x6ab2ff, 0.25);
        fill.position.set(-2.0, -1.0, 2.5);
        scene.add(fill);
        // Shadow texture (shared).
        const shCv = makeRadialTexture('rgba(0,0,0,0.85)', 'rgba(0,0,0,0.0)');
        const shTex = new THREE.CanvasTexture(shCv);
        shTex.colorSpace = THREE.SRGBColorSpace;
        shTex.minFilter = THREE.LinearFilter;
        shTex.magFilter = THREE.LinearFilter;
        shTex.generateMipmaps = false;
        shadowTexRef.current = shTex;
        const group = new THREE.Group();
        scene.add(group);
        groupRef.current = group;
        // Trigger the per-screen build effect by bumping epoch (StrictMode safe).
        setSceneEpoch((n) => n + 1);
        return () => {
            renderer.dispose();
            shadowTexRef.current?.dispose();
            shadowTexRef.current = null;
            for (const t of screenTexturesRef.current)
                t?.dispose();
            screenTexturesRef.current = [];
            for (const s of screensRef.current) {
                s.mesh.material.dispose();
                s.shadow.material.dispose();
                s.geom.dispose();
                s.shadow.geometry.dispose();
            }
            screensRef.current = [];
            if (bloomMeshRef.current) {
                bloomMeshRef.current.material.dispose();
                bloomMeshRef.current.geometry.dispose();
            }
            bloomMeshRef.current = null;
            bloomMatRef.current = null;
            if (particlesRef.current) {
                particlesRef.current.material.dispose();
            }
            particleGeomRef.current?.dispose();
            particleGeomRef.current = null;
            particlesRef.current = null;
            particleBasePosRef.current = null;
            rendererRef.current = null;
            sceneRef.current = null;
            groupRef.current = null;
            fogRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // Resize.
    React.useEffect(() => {
        const renderer = rendererRef.current;
        const camera = cameraRef.current;
        if (!renderer || !camera)
            return;
        const w = Math.max(1, Math.floor(size.width));
        const h = Math.max(1, Math.floor(size.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // On taller viewports, pull camera back a touch so secondary screens stay visible.
        camDistRef.current = 5.0 + Math.max(0, (1 - (w / h) / 1.6)) * 1.5;
        camera.updateProjectionMatrix();
    }, [size.width, size.height]);
    // Live fog updates.
    React.useEffect(() => {
        const fog = fogRef.current;
        if (!fog)
            return;
        fog.density = fogDensity;
        fog.color.set(fogColor);
    }, [fogDensity, fogColor]);
    // Hold the hero "not ready" until every screenshot texture (GL textures
    // the DOM can't observe) has settled — success or error.
    const [assetReady, setAssetReady] = React.useState(false);
    useHeroAssetGate(assetReady);
    // Load all screenshot textures. StrictMode-safe: cancel + rebuild material
    // in the loader callback so map/emissiveMap bind reliably after double-mount.
    React.useEffect(() => {
        const loader = new THREE.TextureLoader();
        loader.setCrossOrigin('anonymous');
        let cancelled = false;
        // Gate readiness on every non-empty screenshot URL we request.
        let pendingLoads = screenshots.filter((u) => !!u).length;
        const settleLoad = () => {
            pendingLoads -= 1;
            if (pendingLoads <= 0)
                setAssetReady(true);
        };
        if (pendingLoads === 0)
            setAssetReady(true);
        screenshots.forEach((url, idx) => {
            if (!url)
                return;
            loader.load(url, (tex) => {
                if (cancelled) {
                    tex.dispose();
                    settleLoad();
                    return;
                }
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.generateMipmaps = true;
                tex.anisotropy = 8;
                tex.needsUpdate = true;
                screenTexturesRef.current[idx]?.dispose();
                screenTexturesRef.current[idx] = tex;
                const img = tex.image;
                const iw = img?.naturalWidth || img?.width || 0;
                const ih = img?.naturalHeight || img?.height || 0;
                const aspectHW = (iw > 0 && ih > 0) ? (ih / iw) : DEFAULT_ASPECT_HW;
                screenAspectsRef.current[idx] = aspectHW;
                const s = screensRef.current[idx];
                if (s) {
                    s.mat.map = tex;
                    s.mat.emissiveMap = tex;
                    s.mat.color.set('#ffffff');
                    s.mat.needsUpdate = true;
                    s.aspectHW = aspectHW;
                    applyScreenAspect(s);
                }
                settleLoad();
            }, undefined, () => { /* failed — keep slot dark */ settleLoad(); });
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screenshots]);
    // Build the 5 screens + the bloom plane behind the main screen.
    // Re-runs when sizes change or after the one-time scene-init bumps the epoch.
    React.useEffect(() => {
        const group = groupRef.current;
        const shadowTex = shadowTexRef.current;
        if (!group || !shadowTex)
            return;
        // Tear down old.
        for (const s of screensRef.current) {
            group.remove(s.root);
            s.mesh.material.dispose();
            s.shadow.material.dispose();
            s.geom.dispose();
            s.shadow.geometry.dispose();
        }
        screensRef.current = [];
        if (bloomMeshRef.current) {
            group.remove(bloomMeshRef.current);
            bloomMeshRef.current.material.dispose();
            bloomMeshRef.current.geometry.dispose();
            bloomMeshRef.current = null;
            bloomMatRef.current = null;
        }
        for (let i = 0; i < SCREEN_COUNT; i++) {
            const layout = LAYOUTS[i];
            const isMain = i === 0;
            const scale = isMain ? mainScale : secondaryScale;
            const aspectHW = screenAspectsRef.current[i] ?? DEFAULT_ASPECT_HW;
            const existing = screenTexturesRef.current[i] ?? null;
            const emissiveBoost = isMain ? mainEmissive : secondaryEmissive;
            const spread = isMain ? 1.0 : secondarySpread;
            const root = new THREE.Group();
            root.position.set(layout.x * spread, layout.y * spread, layout.z);
            // Pre-tilt for personality — secondaries face slightly inward to keep them all visible.
            root.rotation.set(layout.tiltX, layout.tiltY, 0);
            const mat = new THREE.MeshStandardMaterial({
                color: existing ? new THREE.Color(0xffffff) : new THREE.Color(0x141821),
                map: existing,
                emissive: new THREE.Color(0xffffff),
                emissiveIntensity: emissiveBoost,
                emissiveMap: existing,
                metalness: 0.0,
                roughness: 0.55,
                side: THREE.DoubleSide,
                fog: true,
            });
            const w = scale * BASE_SCREEN_SCALE;
            const h = scale * BASE_SCREEN_SCALE * aspectHW;
            const geom = new THREE.PlaneGeometry(w, h, 1, 1);
            const mesh = new THREE.Mesh(geom, mat);
            root.add(mesh);
            // Soft shadow under the screen.
            const shGeom = new THREE.PlaneGeometry(w * 1.6, h * 1.6, 1, 1);
            const shMat = new THREE.MeshBasicMaterial({
                map: shadowTex,
                transparent: true,
                depthWrite: false,
                opacity: 0.45,
                color: new THREE.Color(0x000000),
                fog: true,
            });
            const shadow = new THREE.Mesh(shGeom, shMat);
            shadow.position.set(0, -h / 2 - 0.12, -0.02);
            shadow.rotation.set(-Math.PI / 2, 0, 0);
            root.add(shadow);
            group.add(root);
            const entry = {
                root,
                mesh,
                shadow,
                mat,
                geom,
                aspectHW,
                layout,
                isMain,
                scale,
            };
            screensRef.current.push(entry);
            // Re-apply offsets/geometry now (covers the case where the texture
            // has already loaded by the time we got here — common in StrictMode).
            applyScreenAspect(entry);
        }
        // Chromatic bloom behind the main screen. Big screen-facing additive plane.
        const bloomGeom = new THREE.PlaneGeometry(1, 1, 1, 1);
        const bloomCv = makeRadialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.0)');
        const bloomTex = new THREE.CanvasTexture(bloomCv);
        bloomTex.colorSpace = THREE.SRGBColorSpace;
        bloomTex.minFilter = THREE.LinearFilter;
        bloomTex.magFilter = THREE.LinearFilter;
        bloomTex.generateMipmaps = false;
        const bloomMat = new THREE.MeshBasicMaterial({
            map: bloomTex,
            color: new THREE.Color(bloomColor),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity: bloomStrength,
            fog: false,
        });
        const bloomMesh = new THREE.Mesh(bloomGeom, bloomMat);
        // Sized to extend well beyond the main screen, sat just behind it.
        const bloomSize = mainScale * BASE_SCREEN_SCALE * 3.2;
        bloomMesh.scale.set(bloomSize, bloomSize * 0.7, 1);
        bloomMesh.position.set(LAYOUTS[0].x, LAYOUTS[0].y, LAYOUTS[0].z - 0.4);
        group.add(bloomMesh);
        bloomMeshRef.current = bloomMesh;
        bloomMatRef.current = bloomMat;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        sceneEpoch,
        mainScale,
        secondaryScale,
        mainEmissive,
        secondaryEmissive,
        secondarySpread,
    ]);
    // Live bloom updates.
    React.useEffect(() => {
        const mat = bloomMatRef.current;
        if (!mat)
            return;
        mat.color.set(bloomColor);
        mat.opacity = bloomStrength;
    }, [bloomColor, bloomStrength]);
    // Ambient particles — rebuild only when count changes.
    React.useEffect(() => {
        const scene = sceneRef.current;
        if (!scene)
            return;
        // Tear down old.
        if (particlesRef.current) {
            scene.remove(particlesRef.current);
            particlesRef.current.material.dispose();
        }
        particleGeomRef.current?.dispose();
        particleGeomRef.current = null;
        particlesRef.current = null;
        particleBasePosRef.current = null;
        const count = Math.max(0, Math.round(ambientParticles));
        if (count === 0)
            return;
        const positions = new Float32Array(count * 3);
        // Deterministic-ish placement using a cheap LCG so SSR/StrictMode stays stable enough.
        let s = 1234567;
        const r = () => {
            s = (s * 1103515245 + 12345) & 0x7fffffff;
            return s / 0x7fffffff;
        };
        for (let i = 0; i < count; i++) {
            positions[i * 3 + 0] = (r() - 0.5) * 12;
            positions[i * 3 + 1] = (r() - 0.5) * 7;
            positions[i * 3 + 2] = -1 - r() * 6; // all behind the main screen
        }
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            color: 0xb8d4ff,
            size: 0.025,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true,
            fog: true,
        });
        const points = new THREE.Points(geom, mat);
        scene.add(points);
        particlesRef.current = points;
        particleGeomRef.current = geom;
        particleBasePosRef.current = positions.slice();
    }, [ambientParticles]);
    useHeroAnimationFrame(rootRef, ({ delta }) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        const group = groupRef.current;
        if (!renderer || !scene || !camera || !group)
            return;
        const dt = reducedMotion ? 0 : Math.min(delta, 0.05);
        elapsedRef.current += dt;
        const t = elapsedRef.current;
        // Group offset.
        group.position.x = groupOffsetX;
        group.position.y = groupOffsetY;
        // Cursor-orbit math: pointer (0..1) → yaw (±20°) / pitch (±10°) at parallax=1.
        // Smoothed exponentially. Then convert to spherical camera position
        // orbiting the origin at radius camDist.
        const px = (input?.x ?? 0.5) * 2 - 1; // -1..1
        const py = (input?.y ?? 0.5) * 2 - 1;
        const targetYaw = -px * (Math.PI / 9) * parallaxStrength; // ±20°
        const targetPitch = py * (Math.PI / 18) * parallaxStrength; // ±10°
        const ease = easeExp(delta, 4.5);
        yawRef.current += (targetYaw - yawRef.current) * ease;
        pitchRef.current += (targetPitch - pitchRef.current) * ease;
        const yaw = yawRef.current;
        const pitch = pitchRef.current;
        const camDist = camDistRef.current;
        camera.position.set(Math.sin(yaw) * Math.cos(pitch) * camDist, Math.sin(pitch) * camDist, Math.cos(yaw) * Math.cos(pitch) * camDist);
        camera.lookAt(0, 0, 0);
        // Independent breathing — each screen bobs on its own phase.
        // Y amplitude ≈ 0.04, X amplitude ≈ 0.025, rotation drift ±0.5°.
        const bs = breathingStrength;
        const screens = screensRef.current;
        for (let i = 0; i < screens.length; i++) {
            const s = screens[i];
            const ph = s.layout.phase;
            const yBob = bs * 0.04 * Math.sin(t * 0.55 + ph);
            const xBob = bs * 0.025 * Math.sin(t * 0.42 + ph * 1.31);
            // Tiny rotation drift around the pre-tilt — different periods per axis.
            const rDriftX = bs * (0.5 * Math.PI / 180) * Math.sin(t * 0.31 + ph);
            const rDriftY = bs * (0.5 * Math.PI / 180) * Math.sin(t * 0.27 + ph * 0.71);
            const rDriftZ = bs * (0.4 * Math.PI / 180) * Math.sin(t * 0.23 + ph * 1.13);
            const spread = s.isMain ? 1.0 : secondarySpread;
            s.root.position.x = s.layout.x * spread + xBob;
            s.root.position.y = s.layout.y * spread + yBob;
            s.root.position.z = s.layout.z;
            s.root.rotation.x = s.layout.tiltX + rDriftX;
            s.root.rotation.y = s.layout.tiltY + rDriftY;
            s.root.rotation.z = rDriftZ;
        }
        // Particles slow drift — phase by particle-index so they're not lockstep.
        const points = particlesRef.current;
        const baseP = particleBasePosRef.current;
        if (points && baseP && points.geometry) {
            const attr = points.geometry.getAttribute('position');
            const arr = attr.array;
            const N = baseP.length / 3;
            for (let i = 0; i < N; i++) {
                const bx = baseP[i * 3 + 0];
                const by = baseP[i * 3 + 1];
                const bz = baseP[i * 3 + 2];
                // Tiny per-particle sine drift — different frequency per axis.
                arr[i * 3 + 0] = bx + 0.05 * Math.sin(t * 0.12 + i * 0.93);
                arr[i * 3 + 1] = by + 0.04 * Math.sin(t * 0.10 + i * 1.71);
                arr[i * 3 + 2] = bz + 0.04 * Math.sin(t * 0.08 + i * 0.51);
            }
            attr.needsUpdate = true;
        }
        renderer.render(scene, camera);
    });
    return (_jsx("canvas", { ref: canvasRef, className: "crazygl-zg-canvas", "aria-hidden": "true" }));
}
