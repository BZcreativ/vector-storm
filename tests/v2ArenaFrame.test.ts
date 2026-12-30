import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {
    clockToTheta,
    computeFloorSpillFalloff,
    computeRingArcWorldCentroid,
    CORNER_CAP_INNER_FACE,
    CORNER_CAP_OUTER_FACE,
    createChamferedBarGeometry,
    createMineralTorusArcGeometry,
    FRAME_BAR_SPAN,
    RING2_ARC_OSC_AMP,
    RING2_ARC_OSC_FREQ,
    RING2_ARCS,
    RING2_RADIUS,
    RING2_TILT_X,
    RING2_TILT_Z,
    SIDE_SPILL_WEIGHT,
    TOP_RED_SPILL_WEIGHT,
} from '../src/v2/explorations/frameGeometryMath';
import {
    ARENA_FRAME_PALETTE,
    ARENA_FRAME_PALETTE_HEX,
    PALETTE,
    PALETTE_HEX,
} from '../src/v2/explorations/palette';

describe('VECTOR STORM V2 coloured translucent arena frame math & palette', () => {
    it('assigns exact hex colours to all six segments while preserving core PALETTE', () => {
        expect(ARENA_FRAME_PALETTE).toEqual({
            topRed: 0xff3b30,
            leftViolet: 0xa855f7,
            rightTeal: 0x20d6c7,
            bottomBlue: 0x315bff,
            outerLeftGreen: 0x20e878,
            outerRightAmber: 0xff8a24,
        });
        expect(ARENA_FRAME_PALETTE_HEX).toEqual({
            topRed: '#FF3B30',
            leftViolet: '#A855F7',
            rightTeal: '#20D6C7',
            bottomBlue: '#315BFF',
            outerLeftGreen: '#20E878',
            outerRightAmber: '#FF8A24',
        });

        // Core gameplay palette remains untouched
        expect(PALETTE.VOLT_LIME).toBe(0xd4f36a);
        expect(PALETTE.VERMILION).toBe(0xff654e);
        expect(PALETTE_HEX.OBSIDIAN).toBe('#11151B');
        expect(PALETTE_HEX.PORCELAIN).toBe('#E8E3D8');

        // No accidental double-sRGB conversion
        for (const [id, hexNum] of Object.entries(ARENA_FRAME_PALETTE)) {
            const c = new THREE.Color(hexNum);
            expect(c.getHex(), `THREE.Color round-trip for ${id}`).toBe(hexNum);
            expect(new THREE.Color(ARENA_FRAME_PALETTE_HEX[id as keyof typeof ARENA_FRAME_PALETTE_HEX]).getHex()).toBe(hexNum);
        }
    });

    it('maps analog clock angles cleanly and keeps Ring 2 Green left and Amber right over time', () => {
        expect(clockToTheta(3)).toBeCloseTo(0, 6);
        expect(clockToTheta(12)).toBeCloseTo(Math.PI * 0.5, 6);
        expect(clockToTheta(6)).toBeCloseTo(-Math.PI * 0.5, 6);
        expect(clockToTheta(9)).toBeCloseTo(-Math.PI, 6);

        const expectedSpan = (75 * Math.PI) / 180;
        expect(RING2_ARCS.outerLeftGreen.arcLength).toBeCloseTo(expectedSpan, 6);
        expect(RING2_ARCS.outerRightAmber.arcLength).toBeCloseTo(expectedSpan, 6);

        for (let t = 0; t <= 100; t += 0.5) {
            const oscY = Math.sin(t * RING2_ARC_OSC_FREQ) * RING2_ARC_OSC_AMP;
            const leftCentroid = computeRingArcWorldCentroid(
                RING2_RADIUS,
                RING2_ARCS.outerLeftGreen.startTheta,
                RING2_ARCS.outerLeftGreen.arcLength,
                oscY,
                RING2_TILT_X,
                RING2_TILT_Z,
            );
            const rightCentroid = computeRingArcWorldCentroid(
                RING2_RADIUS,
                RING2_ARCS.outerRightAmber.startTheta,
                RING2_ARCS.outerRightAmber.arcLength,
                oscY,
                RING2_TILT_X,
                RING2_TILT_Z,
            );

            expect(leftCentroid.x).toBeLessThan(-12);
            expect(rightCentroid.x).toBeGreaterThan(12);
        }
    });

    it('tucks straight translucent rails cleanly inside corner caps without gaps or protrusion', () => {
        const halfSpan = FRAME_BAR_SPAN * 0.5;
        expect(halfSpan - CORNER_CAP_INNER_FACE).toBeGreaterThan(0);
        expect(halfSpan).toBeLessThan(CORNER_CAP_OUTER_FACE);
    });

    it('computes monotonic inward floor spill with corner taper and halved top-red intensity', () => {
        const midEdge = computeFloorSpillFalloff(0, 0, 10, SIDE_SPILL_WEIGHT);
        const midInner1 = computeFloorSpillFalloff(0.85, 0, 10, SIDE_SPILL_WEIGHT);
        const midInner2 = computeFloorSpillFalloff(2.0, 0, 10, SIDE_SPILL_WEIGHT);
        const nearCorner = computeFloorSpillFalloff(0, 9.6, 10, SIDE_SPILL_WEIGHT);

        expect(midEdge).toBeCloseTo(SIDE_SPILL_WEIGHT, 6);
        expect(midInner1).toBeLessThan(midEdge);
        expect(midInner2).toBeLessThan(midInner1);
        expect(nearCorner).toBeLessThan(midEdge);
        expect(TOP_RED_SPILL_WEIGHT).toBeLessThanOrEqual(SIDE_SPILL_WEIGHT * 0.55);
    });

    it('bakes valid position, normal, uv, and aEdge attributes on chamfered bar and torus arc geometries', () => {
        const bar = createChamferedBarGeometry(FRAME_BAR_SPAN, 0.62, 0.26, 0.085);
        const arc = createMineralTorusArcGeometry(RING2_RADIUS, 0.43, 18, 44, RING2_ARCS.outerLeftGreen.arcLength);

        for (const geo of [bar, arc]) {
            const pos = geo.attributes.position;
            const norm = geo.attributes.normal;
            const uv = geo.attributes.uv;
            const edge = geo.attributes.aEdge;

            expect(pos.count).toBeGreaterThan(24);
            expect(norm.count).toBe(pos.count);
            expect(uv.count).toBe(pos.count);
            expect(edge.count).toBe(pos.count);

            let minEdge = Infinity;
            let maxEdge = -Infinity;
            for (let i = 0; i < edge.count; i += 1) {
                const val = edge.getX(i);
                minEdge = Math.min(minEdge, val);
                maxEdge = Math.max(maxEdge, val);
            }
            expect(minEdge).toBeLessThan(0.2);
            expect(maxEdge).toBeGreaterThan(0.8);
            geo.dispose();
        }
    });
});
