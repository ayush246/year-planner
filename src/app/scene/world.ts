import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { CategoryId } from '../planner/plans';
import type { Theme } from '../planner/themes';

/** The models from Blender (see blender/build.py), with the materials they share. */
export interface World {
  part(name: string): THREE.Object3D;
  toy(category: CategoryId): THREE.Object3D;
  crown: Spot[];
  /** Where lights glow at night, on a month's island or, for 12, around the great tree; 13 is the notice board. */
  halos(island: number): Spot[];
  /** The animated things that live on a month's island. There is one of each, so add it once. */
  pets(month: number): THREE.Object3D[];
  /** How the pets move. All clips last PET_SECONDS. */
  clips: readonly THREE.AnimationClip[];
  paint: THREE.MeshStandardMaterial;
  grade: Grade;
  /** Seconds, for whatever sways or ripples. */
  time: THREE.IUniform<number>;
}

export const PET_SECONDS = 12;

/** Colour changes that a theme makes to all scenery at once. */
export interface Grade {
  saturation: THREE.IUniform<number>;
  lift: THREE.IUniform<number>;
  gradeTint: THREE.IUniform<THREE.Color>;
}

export function setGrade(grade: Grade, { saturation, lift, tint }: Theme['grade']): void {
  grade.saturation.value = saturation;
  grade.lift.value = lift;
  grade.gradeTint.value.set(tint);
}

export interface Spot {
  position: THREE.Vector3;
  size: number;
}

export async function loadWorld(onProgress: (share: number) => void): Promise<World> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync('models/world.glb', (event) => {
    if (event.lengthComputable) onProgress(event.loaded / event.total);
  });

  const grade: Grade = {
    saturation: { value: 1 },
    lift: { value: 0 },
    gradeTint: { value: new THREE.Color('#ffffff') },
  };
  // Colour and soft shade are baked into the vertices, so a few materials cover everything.
  const paint = graded(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    grade,
  );
  const time = { value: 0 };
  // Toys are small and close, so they get to be shiny.
  const gloss = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.5,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
  });
  const materials: Record<string, THREE.Material> = {
    paint,
    leaf: graded(
      sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), time, 0.05),
      grade,
    ),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    water: graded(
      ripple(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.1 }),
        time,
      ),
      grade,
    ),
  };
  const parts = new Map(gltf.scene.children.map((child) => [child.name, child]));
  for (const [title, child] of parts) {
    child.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name = (object.material as THREE.Material).name;
      const toy = title.startsWith('toy_') && name === 'paint';
      object.material = toy ? gloss : (materials[name] ?? paint);
      object.castShadow = name === 'paint' || name === 'leaf';
      object.receiveShadow = name !== 'glow';
    });
  }

  const part = (name: string): THREE.Object3D => {
    const found = parts.get(name);
    if (!found) throw new Error(`world.glb has no "${name}"`);
    // Compression leaves a transform on each mesh; a wrapper keeps ours separate from it.
    return new THREE.Group().add(found.clone());
  };
  const spots = (prefix: string): Spot[] =>
    [...parts]
      .filter(([name]) => name.startsWith(prefix))
      .map(([, spot]) => ({ position: spot.position.clone(), size: spot.scale.x }));
  return {
    part,
    toy: (category) => part(`toy_${category}`),
    crown: spots('crown_'),
    halos: (island) => spots(`halo_${island}_`),
    pets: (month) =>
      [...parts].filter(([name]) => name.startsWith(`pet_${month}_`)).map(([, pet]) => pet),
    clips: gltf.animations.map((clip) => {
      clip.duration = PET_SECONDS;
      return clip;
    }),
    paint,
    grade,
    time,
  };
}

/** Puts the theme's colour changes on top of whatever else a material does. */
export function graded<T extends THREE.Material>(material: T, grade: Grade): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, grade);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float saturation;\nuniform float lift;\nuniform vec3 gradeTint;',
      )
      .replace(
        '#include <alphatest_fragment>',
        `float grey = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = max(vec3(0.0), mix(vec3(grey), diffuseColor.rgb, saturation));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), lift) * gradeTint;
        #include <alphatest_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `graded ${key}`;
  return material;
}

/** Leaves move in the wind, more the higher they are. */
export function sway<T extends THREE.Material>(
  material: T,
  time: THREE.IUniform<number>,
  reach: number,
): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['time'] = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 spot = vec4(transformed, 1.0);
        float size = length(modelMatrix[0].xyz);
        #ifdef USE_INSTANCING
          spot = instanceMatrix * spot;
          size *= length(instanceMatrix[0].xyz);
        #endif
        spot = modelMatrix * spot;
        float gust = sin(time * 1.3 + spot.x * 0.6 + spot.z * 0.4) + 0.5 * sin(time * 2.9 + spot.z * 1.7 + spot.y);
        transformed.xz += vec2(gust, gust * 0.5) * ${reach.toFixed(3)} * smoothstep(0.4, 3.0, spot.y) / max(size, 0.0001);`,
      );
  };
  material.customProgramCacheKey = () => `sway ${reach}`;
  return material;
}

/** Slow webs of light on the water. */
function ripple<T extends THREE.Material>(material: T, time: THREE.IUniform<number>): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['time'] = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlace;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float time;\nvarying vec2 vPlace;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wave = vPlace * 2.6;
        for (int i = 1; i < 4; i++) {
          float n = float(i);
          wave += vec2(sin(wave.y * 1.3 + time * 0.5 + n), cos(wave.x * 1.2 - time * 0.4 + n * 2.0)) * 0.6;
        }
        float web = pow(1.0 - abs(sin(wave.x) * cos(wave.y)), 9.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), web * 0.3);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + 0.06 * vec3(sin(wave.x), 0.0, cos(wave.y)));`,
      );
  };
  material.customProgramCacheKey = () => 'ripple';
  return material;
}
