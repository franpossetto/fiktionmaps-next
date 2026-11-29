/** Same radius the hunt pipeline uses when it flags a filming location as already mapped. */
export const PLACE_DUPLICATE_RADIUS_METERS = 100

/** Coordinates supplied by the researcher must land this close to the geocoder. */
export const PLACE_LOCATION_VERIFY_RADIUS_METERS = 500

/** Warn when a verified pin is this far from an existing city's center. Same threshold as the place picker. */
export const PLACE_CITY_CENTER_WARNING_METERS = 100_000

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthRadius = 6_371_000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
