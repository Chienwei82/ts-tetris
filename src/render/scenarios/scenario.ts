import * as THREE from 'three';
import type { SceneParts } from '../scene.js';
import type { ScenarioMeta } from './scenarioCatalog.js';

/** Valores estáticos de un escenario: cielo, niebla, luces y suelo. */
export interface ScenarioLook {
  /** Sky gradient stops, top -> horizon. */
  sky: [number, number, number, number];
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  key: { color: number; intensity: number };
  fill: { color: number; intensity: number };
  ground: { color: number; gridOpacity: number };
  clouds: { color: number; speed: number; visible: boolean };
  /** Ambient confetti alpha multiplier (dark stages dim it). */
  confetti: number;
  /** Wind multiplier shared by clouds and weather fields. */
  wind: number;
}

/**
 * Interfaz común de cada escenario. Cada módulo de escenario la implementa y se
 * registra en ScenarioRegistry. Así se pueden añadir escenarios nuevos sin tocar
 * el gestor ni el bucle principal.
 */
export interface Scenario {
  /** Identificador único y estable del escenario. */
  readonly id: string;
  /** Nombre legible (para el HUD). */
  readonly name: string;
  /** Ícono corto (para el HUD). */
  readonly icon: string;
  /** Nivel a partir del cual este escenario está disponible. */
  readonly minLevel: number;
  /** Apariencia estática (usada también para interpolar transiciones). */
  readonly look: ScenarioLook;

  /**
   * Construye los elementos visuales del escenario en la escena Three.js.
   * Se llama al activar el escenario. Debe registrar todo lo que cree para
   * poder liberarlo con release().
   */
  build(parts: SceneParts): void;
  /** Animación por frame mientras el escenario está activo. */
  update(dt: number): void;
  /** Libera toda la memoria de GPU (geometrías, materiales, texturas) y
   *  elimina los meshes de la escena. Se llama al cambiar de escenario. */
  release(): void;
}

/** Recursos desechables que un escenario crea durante build(). */
export interface ScenarioResources {
  meshes: THREE.Object3D[];
  lights: THREE.Light[];
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  textures: THREE.Texture[];
  points: THREE.Points[];
}

/** Bandeja vacía de recursos para que cada escenario registre lo que crea. */
export function emptyResources(): ScenarioResources {
  return { meshes: [], lights: [], materials: [], geometries: [], textures: [], points: [] };
}

/** Especificación de un escenario con escenografía (sin estado propio). */
export interface SceneryScenarioSpec {
  readonly meta: ScenarioMeta;
  readonly look: ScenarioLook;
  /** Construye la escenografía y registra en `res` todo lo que deba liberarse. */
  build(parts: SceneParts, res: ScenarioResources): void;
  /** Animación opcional por frame; por defecto el escenario es estático. */
  update?(dt: number): void;
}

/**
 * Fábrica de escenarios con escenografía. Gestiona el ciclo de vida
 * build → release (incluida la liberación de GPU) en un cierre: los módulos de
 * escenario solo aportan datos y construcción, sin estado escondido en el
 * objeto ni casts a `any` para colgarlo.
 */
export function createSceneryScenario(spec: SceneryScenarioSpec): Scenario {
  let resources: ScenarioResources | null = null;
  return {
    id: spec.meta.id,
    name: spec.meta.name,
    icon: spec.meta.icon,
    minLevel: spec.meta.minLevel,
    look: spec.look,
    build(parts: SceneParts): void {
      // Si una vida anterior quedó sin liberar, se limpia antes de reconstruir.
      if (resources) { disposeResources(resources); resources = null; }
      const res = emptyResources();
      spec.build(parts, res);
      resources = res;
    },
    update(dt: number): void { spec.update?.(dt); },
    release(): void {
      if (resources) {
        disposeResources(resources);
        resources = null;
      }
    },
  };
}

export function disposeResources(res: ScenarioResources): void {
  for (const mesh of res.meshes) {
    if (mesh.parent) mesh.parent.remove(mesh);
  }
  for (const light of res.lights) {
    if (light.parent) light.parent.remove(light);
  }
  for (const mat of res.materials) mat.dispose();
  for (const geo of res.geometries) geo.dispose();
  for (const tex of res.textures) tex.dispose();
  for (const pts of res.points) {
    if (pts.parent) pts.parent.remove(pts);
    pts.geometry.dispose();
    if (pts.material) {
      const m = pts.material as THREE.Material;
      if (Array.isArray(m)) {
        for (const mm of m) mm.dispose();
      } else {
        m.dispose();
      }
    }
  }
}
