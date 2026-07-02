import * as React from 'react';
interface StageProps {
    rootRef: React.RefObject<HTMLElement | null>;
    size: {
        width: number;
        height: number;
        dpr: number;
    };
    input: {
        x: number;
        y: number;
        active: boolean;
    };
    seed: number;
    reducedMotion: boolean;
    screenshots: string[];
    mainEmissive: number;
    secondaryEmissive: number;
    mainScale: number;
    secondaryScale: number;
    secondarySpread: number;
    groupOffsetX: number;
    groupOffsetY: number;
    parallaxStrength: number;
    breathingStrength: number;
    fogDensity: number;
    fogColor: string;
    bloomColor: string;
    bloomStrength: number;
    ambientParticles: number;
    transparent: boolean;
}
export default function ZeroGravityStage(props: StageProps): import("react/jsx-runtime").JSX.Element;
export {};
