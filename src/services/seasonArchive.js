import { safeKey } from './dataStore.js';

// Pure state-level archive helper (kept for compatibility and unit tests).
export function archiveSeason(root, season) {
  if (!root || typeof root !== 'object') return;
  if (root.gamif_seasons?.[season.id]) return;
  return {
    ...root,
    gamif_seasons: {
      ...root.gamif_seasons,
      [season.id]: {
        ...season,
        snapshot: root['2x18_contributions'] || {},
        awardSnapshot: root.gamif_awards || {},
        titleSnapshot: root.gamif_titles || {},
      },
    },
    '2x18_contributions': Object.fromEntries(
      Object.keys(root['2x18_contributions'] || {}).map(id => [id, 0])
    ),
    gamif_awards: null,
  };
}

/**
 * Builds an atomic multi-path RTDB update map that touches ONLY:
 * - `gamif_seasons/<id>`
 * - `2x18_contributions/<uid>` (reset to 0)
 * - `gamif_awards` (cleared to null)
 *
 * Requires NO root `/` `.read` or `.write` rule in Firebase RTDB.
 */
export function buildSeasonArchiveUpdates(
  { contributions = {}, awards = {}, titles = {}, seasons = {} } = {},
  season
) {
  if (!season?.id || !season?.name) {
    throw new Error('Thông tin mùa giải không hợp lệ.');
  }
  const seasonKey = safeKey(season.id);
  if (seasons && seasons[seasonKey]) {
    throw new Error('Mùa giải này đã được lưu trước đó.');
  }
  const safeContribs = contributions && typeof contributions === 'object' ? contributions : {};
  const updates = {
    [`gamif_seasons/${seasonKey}`]: {
      ...season,
      snapshot: safeContribs,
      awardSnapshot: awards && typeof awards === 'object' ? awards : {},
      titleSnapshot: titles && typeof titles === 'object' ? titles : {},
    },
    gamif_awards: null,
  };
  for (const id of Object.keys(safeContribs)) {
    updates[`2x18_contributions/${safeKey(id)}`] = 0;
  }
  return updates;
}
