import * as React from 'react';
import CrazyGLWrapper, {
	useContent,
	useHeroReady,
	type HeroComponentProps,
} from '@crazygl/core';
import metadata from './metadata.json';
import './style.css';

/* ─────────────────────────────────────────────────────────────────────────
   Zero Gravity UI — product screens floating in dark space.

   Composition statement
     - Five emissive screen planes arranged at varying depths. Plane 0 sits
       in front (the "main" screen, larger and brighter); planes 1..4 drift
       behind at z ∈ [-1.2, -3.0], spread across X ∈ [-2.5, +2.5] and
       Y ∈ [-1.5, +1.5].
     - Each plane carries its own screenshot texture (MeshStandardMaterial
       with map + emissiveMap). Per-screen geometry aspect is derived from
       the loaded texture's pixel dimensions (W/H), mirroring the StackStage
       pattern from hero-card-stack.
     - Independent breathing: each screen bobs with a per-screen sine
       offset (Y ≈ ±0.04, X ≈ ±0.025) at a unique phase, and drifts a tiny
       rotation (±0.5°) around each axis. Sells "weightless," not "frantic."
     - Cursor orbit: pointer movement orbits the camera around the origin
       (±20° yaw, ±10° pitch at parallaxStrength=1). Exponentially smoothed.
       Same recipe the brief specifies — yaw/pitch drive a spherical camera
       position; camera always looks at the origin.
     - Soft shadows: each screen has a slightly larger flat ShadowPlane
       below it (Gaussian radial canvas texture), tracked to the screen's
       Y position. Lays flat (rotated -π/2 around X).
     - Chromatic bloom: a single additive plane behind the main screen
       carrying a radial-gradient cool-blue texture. Sells "in focus."
     - FogExp2 fades the back screens into the bg — sells the depth.
     - Far ambient particles (~80 by default) as additive Points for the
       "space" feel. Allocated once.

   Coordinate spaces
     world   — three world units. Group anchored near origin.
     uv      — plane UVs (0..1).
     u_input — wrapper pointer 0..1 (top-left origin).

   References
     - hero-card-stack StackStage — per-card aspect from intrinsic texture
       and StrictMode-safe loader pattern.
     - hero-floating-metal-frame — radial gradient backdrop + Gaussian
       contact shadow CanvasTexture.
     - hero-command-center — sceneEpoch pattern for StrictMode double-mount.
   ───────────────────────────────────────────────────────────────────────── */

const ZeroGravityStage = React.lazy(() => import('./ZeroGravityStage'));

type ContentAlign = 'start' | 'center' | 'end';

function ZeroGravityUIHero(props: HeroComponentProps) {
	const {
		size,
		input,
		seed,
		reducedMotion,
		rootRef,
		// Screens
		screenshot1 = 'https://crazygl.com/samples/screenshot-dashboard-dark.avif',
		screenshot2 = 'https://crazygl.com/samples/screenshot-dashboard-dark-2.avif',
		screenshot3 = 'https://crazygl.com/samples/screenshot-video-editor-dark.avif',
		screenshot4 = 'https://crazygl.com/samples/screenshot-dashboard-light.avif',
		screenshot5 = 'https://crazygl.com/samples/screenshot-video-editor-light.avif',
		mainEmissive = 0.7,
		secondaryEmissive = 0.5,
		mainScale = 1.3,
		secondaryScale = 0.85,
		secondarySpread = 1.0,
		// Group
		groupOffsetX = 0,
		groupOffsetY = 0,
		// Motion
		parallaxStrength = 0.55,
		breathingStrength = 0.74,
		// Atmosphere
		fogDensity = 0.035,
		fogColor = '#02040c',
		bloomColor = '#6ab2ff',
		bloomStrength = 0.34,
		ambientParticles = 145,
		bgEdge = '#02040c',
		bgCenter = '#080c20',
		transparentBackground = false,
		// Layout (wrapper-auto)
		contentAlign = 'start' as ContentAlign,
		paddingX = 64,
		paddingY = 48,
	} = props as any;

	const content = useContent(props);
	useHeroReady(props);
	const [mounted, setMounted] = React.useState(false);
	React.useEffect(() => setMounted(true), []);

	const align: React.CSSProperties =
		contentAlign === 'end'
			? { justifyContent: 'flex-end', textAlign: 'right' }
			: contentAlign === 'center'
				? { justifyContent: 'center', textAlign: 'center' }
				: { justifyContent: 'flex-start', textAlign: 'left' };

	const screenshots = React.useMemo(
		() => [screenshot1, screenshot2, screenshot3, screenshot4, screenshot5],
		[screenshot1, screenshot2, screenshot3, screenshot4, screenshot5],
	);

	const bgStyle: React.CSSProperties = transparentBackground
		? { background: 'transparent' }
		: {
			background: `radial-gradient(ellipse at 50% 50%, ${bgCenter} 0%, ${bgEdge} 78%)`,
		};

	return (
		<>
			<crazygl-stage
				style={{
					position: 'absolute',
					inset: 0,
					zIndex: 0,
					overflow: 'hidden',
					...bgStyle,
				} as React.CSSProperties}
			>
				{mounted ? (
					<React.Suspense fallback={null}>
						<ZeroGravityStage
							rootRef={rootRef}
							size={size}
							input={input}
							seed={seed}
							reducedMotion={reducedMotion}
							screenshots={screenshots}
							mainEmissive={mainEmissive}
							secondaryEmissive={secondaryEmissive}
							mainScale={mainScale}
							secondaryScale={secondaryScale}
							secondarySpread={secondarySpread}
							groupOffsetX={groupOffsetX}
							groupOffsetY={groupOffsetY}
							parallaxStrength={parallaxStrength}
							breathingStrength={breathingStrength}
							fogDensity={fogDensity}
							fogColor={fogColor}
							bloomColor={bloomColor}
							bloomStrength={bloomStrength}
							ambientParticles={ambientParticles}
							transparent={!!transparentBackground}
						/>
					</React.Suspense>
				) : null}
			</crazygl-stage>
			<crazygl-content
				style={{
					position: 'absolute',
					inset: 0,
					display: 'flex',
					alignItems: 'center',
					zIndex: 1,
					pointerEvents: 'none',
					padding: `${paddingY}px ${paddingX}px`,
					...align,
				} as React.CSSProperties}
			>
				<div className="crazygl-zg-content">{content.node}</div>
			</crazygl-content>
		</>
	);
}

export { metadata };
export default function ZeroGravityUI(props: any) {
	return <CrazyGLWrapper hero={ZeroGravityUIHero} metadata={metadata as any} {...props} />;
}
