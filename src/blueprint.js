// Reads the blueprint into the shape the generator uses. Every dimension comes from the JSON;
// the only values computed here are direct consequences of it (slopes, wall centre lines).
const rect = ([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 });

export function readPlan(bp) {
  const [GF, F1, RF] = ['GF', '1F', 'RF'].map((id) => bp.levels.find((l) => l.id === id));
  const grid = bp.structural_grid, rooms = {};
  for (const l of bp.levels) for (const r of l.rooms) rooms[r.id] = { ...rect(r.bounds), id: r.id, name: r.name, level: l.id, floor: r.floor_material };

  // z(y) of a flight, whichever way it climbs
  const flight = (r) => {
    const north = r.direction === 'south_to_north';
    const f = { id: r.id, x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, za: north ? r.z_start_m : r.z_end_m, zb: north ? r.z_end_m : r.z_start_m, parapet: r.parapet_thickness_m ?? 0 };
    f.slope = (f.zb - f.za) / (f.y1 - f.y0);
    f.z = (y) => f.za + (y - f.y0) * f.slope;
    f.yAt = (z) => f.y0 + (z - f.za) / f.slope;
    return f;
  };
  const byId = (l, id) => l.find((e) => e.id === id);
  const lower = flight(byId(GF.ramps, 'ramp_gf_to_1f_lower')), upper = flight(byId(GF.ramps, 'ramp_gf_to_1f_upper')), ext = flight(byId(F1.ramps, 'ramp_1f_to_roof'));
  const L = GF.ramp_landing, s = GF.spiral_stair, o = RF.roof_opening, wall = (t) => RF.sculptural_solarium_walls.find((w) => w.type === t);

  return {
    bp, grid, rooms, T: grid.slab_thickness_m, colR: grid.pilotis_diameter_m / 2, fp: GF.footprint, skin: F1.facade.thickness_m, wallT: GF.partition_thickness_m,
    Z: { GF: GF.elevation_m, F1: F1.elevation_m, RF: RF.elevation_m },
    ceil: { GF: GF.elevation_m + GF.ceiling_height_m, F1: F1.elevation_m + F1.ceiling_height_m },
    lower, upper, ext, landing: { ...L, z: L.z_m }, well: F1.floor_openings[0].polygon, railH: GF.handrail_height_m,
    stair: { x: s.center[0], y: s.center[1], r: s.radius_m, z0: s.z_start_m, z1: s.z_end_m, per: s.risers_per_storey, entry: s.entry_deg },
    sky: { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, slotX0: o.ramp_slot.x0, slotY1: o.ramp_slot.y1 },
    arc: GF.enclosed_core.north_curved_glazing, eastWall: GF.enclosed_core.east_return_wall, door: GF.enclosed_core.main_entry_door, garageDoor: GF.enclosed_core.garage_vehicle_door,
    doorways: { GF: GF.doorways, '1F': F1.doorways }, galleryWall: F1.gallery_terrace_wall, ribbons: F1.facade.ribbon_windows, slide: F1.facade.terrace_sliding_glass,
    basin: GF.purification_basin, bath: F1.bath_fixtures, framed: wall('framed_sky_aperture'), windbreak: wall('curved_windbreak'), parapet: RF.parapet_height_m,
    lamps: [GF, F1].flatMap((l) => ['always_on', 'evening'].flatMap((k) => l.ceiling_lights[k].map(([x, y]) => ({ x, y, z: l.elevation_m + l.ceiling_height_m, d: l.ceiling_lights.globe_diameter_m, always: k === 'always_on', ch: k === 'always_on' ? 'always' : l.id === '1F' ? (x < 6 ? 'kitchen' : x > 17 ? (y > 9.5 ? 'bed' : y > 4.75 ? 'bath' : 'study') : y < 3.4 ? (x < 10.75 ? 'son' : 'guest') : 'evening') : 'evening' })))),
    site: bp.site_context, player: bp.player, stops: bp.guided_promenade_stops,
  };
}

// Room under a point, for labels and the minimap.
export function roomAt(plan, x, y, level) {
  const hit = (r) => r.level === level && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
  const order = level === 'RF' ? ['rf_solarium', 'rf_garden'] : Object.keys(plan.rooms);
  return order.map((id) => plan.rooms[id]).find(hit);
}
