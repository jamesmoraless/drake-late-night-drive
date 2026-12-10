import * as THREE from 'three';

/**
 * Geometry that is completely swallowed by fog is discarded instead of drawn
 * as a flat fog-coloured silhouette. That lets the sky gradient, the stars and
 * the (un-fogged) CN Tower show through from kilometres away, and gives the
 * world a PS2-style draw distance.
 */
export function fogCull<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      '#include <fog_fragment>\n#ifdef USE_FOG\n\tif ( fogFactor > 0.985 ) discard;\n#endif',
    );
  };
  return material;
}

/**
 * Additive glows (lamps, taillights, beacons) fade to black with distance
 * instead of blending toward the fog colour, so far-off lights thin out rather
 * than piling up into a bright haze at the vanishing point.
 */
export function fogFade<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      '#ifdef USE_FOG\n\tgl_FragColor.rgb *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );\n#endif',
    );
  };
  return material;
}

export function flat(color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  return fogCull(new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }));
}

export function glow(color: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  return fogCull(new THREE.MeshBasicMaterial({ color, ...extra }));
}

/** World units per kilometre of route. The car drives toward -Z (east). */
export const UNITS_PER_KM = 300;
export const zOfKm = (km: number) => -km * UNITS_PER_KM;

/** Road surface is y = 0; the city and the lake sit below the elevated deck. */
export const GROUND_Y = -10;
export const WATER_Y = -10.6;

export const LANES_EAST = [2.4, 6, 9.6] as const;
export const LANES_WEST = [-2.4, -6, -9.6] as const;
export const PLAYER_LANE_X = LANES_EAST[1];
export const LAMP_SPACING = 32;
