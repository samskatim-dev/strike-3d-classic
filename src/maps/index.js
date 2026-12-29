// STRIKE 3D — map registry wiring: metadata (registry.js) -> builders.
import { MAPS, mapMeta } from './registry.js';
import { buildArena } from '../arena.js';
import { buildDepot } from '../depot.js';
import { buildBeirut } from './beirut.js';

const BUILDERS = {
  arena: buildArena,
  depot: buildDepot,
  beirut: buildBeirut,
};

export const DEFAULT_MAP = 'arena';

export function listMaps() {
  return MAPS.filter((m) => !!BUILDERS[m.id]);
}

export function hasMap(id) {
  return !!id && !!BUILDERS[id];
}

export function getMapMeta(id) {
  return mapMeta(hasMap(id) ? id : DEFAULT_MAP) || MAPS[0];
}

export function buildMap(id, scene, world, RAPIER, gfx) {
  const key = hasMap(id) ? id : DEFAULT_MAP;
  return BUILDERS[key](scene, world, RAPIER, gfx);
}
