import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import type { ClientRequest, IncomingMessage } from "node:http"
import https from "node:https"
import { Readable } from "node:stream"
import type { City } from "../src/cities/domain/city.entity"
import type { CitiesRepositoryPort } from "../src/cities/domain/city.repository"
import type { FictionWithMedia } from "../src/fictions/domain/fiction.entity"
import { attachPlaceImageUseCase } from "../src/places/application/attach-place-image.usecase"
import { importFictionPlacesUseCase } from "../src/places/application/import-fiction-places.usecase"
import { previewFictionPlacesUseCase } from "../src/places/application/preview-fiction-places.usecase"
import { resolveImportCity } from "../src/places/application/resolve-import-city"
import { assessResearchedPlace } from "../src/places/domain/place-import-assessment"
import type { GeocodedPlaceLocation } from "../src/places/domain/place-import-assessment"
import type { PlaceImportRepositoryPort } from "../src/places/domain/place-import.repository"
import { distanceMeters } from "../src/places/domain/place-proximity"
import { importStreetViewSchema } from "../src/places/domain/place-import.schemas"
import { downloadRemoteImageFile, imageFormatFromBytes, isBlockedIpAddress } from "../src/mcp/download-remote-image"

const FICTION_ID = "00000000-0000-4000-8000-000000000010"
const ADMIN_ID = "00000000-0000-4000-8000-000000000001"
const EMPIRE = { lat: 40.7484, lng: -73.9857 }

function offsetLat(meters: number): number {
  return EMPIRE.lat + (meters / 6_371_000) * (180 / Math.PI)
}

function geocoded(overrides: Partial<GeocodedPlaceLocation> = {}): GeocodedPlaceLocation {
  return {
    lat: EMPIRE.lat,
    lng: EMPIRE.lng,
    formattedAddress: "20 W 34th St, New York, United States",
    provider: "mapbox",
    name: "Empire State Building",
    city: "New York",
    region: "New York",
    country: "United States",
    ...overrides,
  }
}

function fiction(published = true): FictionWithMedia {
  return {
    id: FICTION_ID,
    title: "Inception",
    type: "movie",
    year: 2010,
    author: null,
    genre: "thriller",
    description: "A dream heist.",
    active: published,
    slug: "inception",
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: "2020-01-01T00:00:00.000Z",
  }
}

function placeInput(overrides: Record<string, unknown> = {}) {
  return {
    ref: "empire",
    name: "Empire State Building",
    description: "Cobb's team visits the observation deck.",
    locationQuery: "Empire State Building, New York",
    city: "New York",
    country: "United States",
    latitude: EMPIRE.lat,
    longitude: EMPIRE.lng,
    imageUrl: "https://example.com/empire.jpg",
    ...overrides,
  }
}

function testAssessment() {
  const near = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Empire State Building",
    claimedLat: EMPIRE.lat,
    claimedLng: EMPIRE.lng,
    geocoded: geocoded(),
    city: { name: "New York", country: "United States", region: "New York", id: null, slug: null, lat: null, lng: null },
    existing: [
      {
        id: "place-old",
        fictionId: FICTION_ID,
        name: "Old pin",
        slug: "old-pin",
        lat: offsetLat(90),
        lng: EMPIRE.lng,
        active: false,
        status: "approved",
        source: "catalog",
      },
    ],
  })
  assert.equal(distanceMeters(EMPIRE.lat, EMPIRE.lng, offsetLat(90), EMPIRE.lng) < 100, true)
  assert.equal(near.importable, false)
  assert.equal(near.alreadyInCatalog, true)
  assert.equal(near.existing?.published, false)
  assert.equal(near.validationError, null)

  const rejected = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Empire State Building",
    claimedLat: EMPIRE.lat,
    claimedLng: EMPIRE.lng,
    geocoded: geocoded(),
    city: { name: "New York", country: "United States", region: null, id: null, slug: null, lat: null, lng: null },
    existing: [
      {
        id: "place-rejected",
        fictionId: FICTION_ID,
        name: "Rejected",
        slug: "rejected",
        lat: EMPIRE.lat,
        lng: EMPIRE.lng,
        active: false,
        status: "rejected",
        source: "catalog",
      },
    ],
  })
  assert.equal(rejected.importable, true)

  const otherFiction = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Empire State Building",
    claimedLat: EMPIRE.lat,
    claimedLng: EMPIRE.lng,
    geocoded: geocoded(),
    city: { name: "New York", country: "United States", region: null, id: "city-1", slug: "new-york", lat: EMPIRE.lat, lng: EMPIRE.lng },
    existing: [],
    otherFictionPlaces: [
      {
        id: "other",
        fictionId: "00000000-0000-4000-8000-000000000099",
        name: "Deck",
        slug: "deck",
        lat: EMPIRE.lat,
        lng: EMPIRE.lng,
        active: true,
        status: "approved",
      },
    ],
  })
  assert.equal(otherFiction.importable, true)
  assert.match(otherFiction.warnings[0] ?? "", /another fiction/)

  const clear = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Empire State Building",
    claimedLat: EMPIRE.lat,
    claimedLng: EMPIRE.lng,
    geocoded: geocoded(),
    city: { name: "New York", country: "United States", region: null, id: "city-1", slug: "new-york-united-states", lat: EMPIRE.lat, lng: EMPIRE.lng },
    existing: [
      {
        id: "place-far",
        fictionId: FICTION_ID,
        name: "Far",
        slug: "far",
        lat: offsetLat(120),
        lng: EMPIRE.lng,
        active: true,
        status: "approved",
        source: "catalog",
      },
    ],
  })
  assert.equal(clear.importable, true)
  assert.equal(clear.verified?.cityId, "city-1")

  const mismatch = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Empire State Building",
    claimedLat: EMPIRE.lat,
    claimedLng: EMPIRE.lng,
    geocoded: geocoded({ lat: offsetLat(600) }),
    city: { name: "New York", country: "United States", region: null, id: null, slug: null, lat: null, lng: null },
    existing: [],
  })
  assert.equal(mismatch.importable, false)
  assert.equal(mismatch.validationError, "Coordinates do not match the verified address")

  const zero = assessResearchedPlace({
    fictionId: FICTION_ID,
    placeName: "Nowhere",
    claimedLat: 0,
    claimedLng: 0,
    geocoded: geocoded({ lat: 0, lng: 0 }),
    city: { name: "New York", country: "United States", region: null, id: null, slug: null, lat: null, lng: null },
    existing: [],
  })
  assert.equal(zero.validationError, "Coordinates 0,0 are not a place")
  assert.equal(importStreetViewSchema.safeParse({ latitude: 1, longitude: 1, heading: 360, pitch: 0, fov: 90 }).success, false)
}

async function testCityResolutionOrder() {
  const calls: string[] = []
  const resolved = await resolveImportCity(
    { city: "New York", country: "United States", region: "New York" },
    { city: "NYC", country: "USA" },
    async (name) => {
      calls.push(name)
      if (name === "NYC") return { id: "city-nyc", name: "NYC", country: "USA", slug: "nyc-usa", lat: 40.7, lng: -74 }
      return null
    },
  )
  assert.deepEqual(calls, ["New York", "NYC"])
  assert.equal(resolved.city?.id, "city-nyc")
  assert.equal(resolved.name, "NYC")
}

function harness(options?: { geocode?: GeocodedPlaceLocation | null; imageFails?: boolean; repoSkips?: boolean }) {
  const calls = { imports: 0, contributions: 0, uploads: 0, cities: 0 }
  const points: Awaited<ReturnType<PlaceImportRepositoryPort["listFictionPlacePoints"]>> = []
  const cities = new Map<string, City>()
  const saved = new Map<string, { id: string; fictionId: string; slug: string; name: string }>()
  const imageJobs: Array<{ placeId: string; placeSlug: string; imageUrl: string }> = []

  const cityRepo = {
    async findByNameAndCountry(name: string, country: string) {
      return [...cities.values()].find(
        (city) => city.name.toLowerCase() === name.toLowerCase() && city.country.toLowerCase() === country.toLowerCase(),
      ) ?? null
    },
    async findSlugsByPrefix() {
      return [...cities.values()].map((city) => city.slug)
    },
    async create(data: { name: string; country: string; slug: string; lat: number; lng: number; zoom: number }) {
      calls.cities += 1
      const city: City = {
        id: `city-${calls.cities}`,
        name: data.name,
        country: data.country,
        slug: data.slug,
        lat: data.lat,
        lng: data.lng,
        zoom: data.zoom,
        image_url: null,
        created_at: "2020-01-01T00:00:00.000Z",
        updated_at: "2020-01-01T00:00:00.000Z",
      }
      cities.set(city.id, city)
      return city
    },
  } as unknown as CitiesRepositoryPort

  const places: PlaceImportRepositoryPort = {
    async assertAdministrator() {},
    async listFictionPlacePoints() {
      return points.map((point) => ({ ...point }))
    },
    async listCityPlacePoints() {
      return []
    },
    async findByFictionIdAndSlug(fictionId, slug) {
      const found = [...saved.values()].find(
        (place) => place.fictionId === fictionId && place.slug === slug,
      )
      return found ? { id: found.id, slug: found.slug, name: found.name } : null
    },
    async importPlace({ fictionId, data }) {
      calls.imports += 1
      if (!data.city_id) calls.cities += 1
      if (options?.repoSkips) {
        return {
          created: false,
          contributionId: null,
          cityId: null,
          place: {
            id: "00000000-0000-4000-8000-000000000099",
            slug: "existing",
            name: "Existing",
            active: false,
            status: "pending" as const,
          },
        }
      }
      const id = `00000000-0000-4000-8000-0000000000${calls.imports}${calls.imports}`
      const key = `${fictionId}:${data.slug}`
      const slug = saved.has(key) ? `${data.slug}-2` : data.slug
      saved.set(`${fictionId}:${slug}`, { id, fictionId, slug, name: data.name })
      points.push({
        id,
        fictionId,
        name: data.name,
        slug,
        lat: data.latitude,
        lng: data.longitude,
        active: false,
        status: "pending",
      })
      return {
        created: true,
        contributionId: "00000000-0000-4000-8000-0000000000c1",
        cityId: data.city_id ?? "00000000-0000-4000-8000-0000000000c2",
        place: { id, slug, name: data.name, active: false, status: "pending" as const },
      }
    },
  }

  const deps = {
    fictions: {
      async getBySlug(slug: string) {
        return slug === "inception" ? fiction(true) : slug === "draft" ? fiction(false) : null
      },
      async isApprovedActiveFiction() {
        const current = await deps.fictions.getBySlug("inception")
        return current?.active === true && current.id === FICTION_ID
      },
    },
    cities: cityRepo,
    places,
    geocoder: {
      async geocode() {
        return options && "geocode" in options ? options.geocode ?? null : geocoded()
      },
    },
    schedulePlaceImage: (job: { placeId: string; placeSlug: string; imageUrl: string }) => {
      imageJobs.push(job)
    },
  }

  /** Simulates next/server after(): process queued image jobs once the response is done. */
  async function runDeferredImages() {
    for (const job of imageJobs.splice(0)) {
      if (options?.imageFails) throw new Error("Storage unavailable")
      calls.uploads += 1
      void job
    }
  }

  return { deps, calls, points, cities, imageJobs, runDeferredImages }
}

async function testImportCreatesThenSkips() {
  const { deps, calls, imageJobs } = harness()
  const [created] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput()] },
    ADMIN_ID,
    deps,
  )
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")
  assert.equal(created.published, false)
  assert.equal(created.contributionId, "00000000-0000-4000-8000-0000000000c1")
  assert.equal(created.image, "pending")
  assert.equal(created.warnings.length, 0)
  assert.equal(imageJobs.length, 1)
  assert.equal(calls.uploads, 0)
  assert.equal(calls.cities, 1)

  const [retry] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput()] },
    ADMIN_ID,
    deps,
  )
  assert.equal(retry.status, "skipped")
  if (retry.status !== "skipped") throw new Error("Expected skipped")
  assert.equal(retry.reason, "existing_pending_place")
  assert.equal(calls.cities, 1)
  assert.equal(calls.imports, 1)
}

async function testImportDefersImageWithAfter() {
  const { deps, calls, imageJobs, runDeferredImages } = harness()
  const [created] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput()] },
    ADMIN_ID,
    deps,
  )
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")
  assert.equal(created.image, "pending")
  assert.equal(calls.uploads, 0)
  assert.equal(imageJobs.length, 1)
  assert.equal(imageJobs[0]?.imageUrl, "https://example.com/empire.jpg")

  await runDeferredImages()
  assert.equal(calls.uploads, 1)
  assert.equal(imageJobs.length, 0)
}

async function testImportWithoutImageIsNone() {
  const { deps, imageJobs } = harness()
  const [created] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput({ imageUrl: null })] },
    ADMIN_ID,
    deps,
  )
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")
  assert.equal(created.image, "none")
  assert.equal(imageJobs.length, 0)
}

async function testAttachPlaceImageQueuesPending() {
  const { deps, imageJobs, runDeferredImages, calls } = harness()
  const [created] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput({ imageUrl: null })] },
    ADMIN_ID,
    deps,
  )
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")

  const attached = await attachPlaceImageUseCase(
    {
      fictionSlug: "inception",
      placeSlug: created.placeSlug,
      imageUrl: "https://example.com/leavesden.jpg",
    },
    ADMIN_ID,
    {
      fictions: deps.fictions,
      places: deps.places,
      schedulePlaceImage: deps.schedulePlaceImage,
    },
  )
  assert.equal(attached.image, "pending")
  assert.equal(attached.placeSlug, created.placeSlug)
  assert.equal(attached.fictionSlug, "inception")
  assert.equal(imageJobs.length, 1)
  assert.equal(calls.uploads, 0)

  await runDeferredImages()
  assert.equal(calls.uploads, 1)
}

async function testAttachDisambiguatesSharedSlugAcrossFictions() {
  const { deps, imageJobs } = harness()
  const [created] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput({ imageUrl: null })] },
    ADMIN_ID,
    deps,
  )
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")

  // Same place slug under another fiction id must not steal the inception row.
  await deps.places.importPlace({
    fictionId: "00000000-0000-4000-8000-000000000099",
    data: {
      slug: created.placeSlug,
      name: "Other Empire",
      description: "Same slug, other fiction",
      relation_kind: "filmed",
      shoot_environment: null,
      city_id: "00000000-0000-4000-8000-0000000000c2",
      city_name: null,
      city_country: null,
      city_slug: null,
      location_name: "Empire State Building",
      formatted_address: "20 W 34th St",
      latitude: EMPIRE.lat,
      longitude: EMPIRE.lng,
      provider: "mapbox",
      street_view: null,
    },
  })

  const attached = await attachPlaceImageUseCase(
    {
      fictionSlug: "inception",
      placeSlug: created.placeSlug,
      imageUrl: "https://example.com/empire.jpg",
    },
    ADMIN_ID,
    {
      fictions: deps.fictions,
      places: deps.places,
      schedulePlaceImage: deps.schedulePlaceImage,
    },
  )
  assert.equal(attached.placeId, created.placeId)
  assert.equal(imageJobs[0]?.placeId, created.placeId)
}

async function testUnverifiedPlaceDoesNotWrite() {
  const { deps, calls } = harness({ geocode: null })
  const [result] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput()] },
    ADMIN_ID,
    deps,
  )
  assert.equal(result.status, "error")
  if (result.status !== "error") throw new Error("Expected error")
  assert.equal(result.error, "Could not verify the location")
  assert.equal(calls.imports, 0)
  assert.equal(calls.cities, 0)
}

async function testUnpublishedFiction() {
  const { deps, calls } = harness()
  deps.fictions.getBySlug = async () => fiction(false)
  deps.fictions.isApprovedActiveFiction = async () => false
  await assert.rejects(
    () => importFictionPlacesUseCase({ fictionSlug: "draft", places: [placeInput()] }, ADMIN_ID, deps),
    /Fiction is not published/,
  )
  assert.equal(calls.imports, 0)
}

async function testPreviewFlagsBatchDuplicate() {
  const { deps } = harness()
  const preview = await previewFictionPlacesUseCase(
    {
      fictionSlug: "inception",
      places: [
        placeInput({ ref: "a" }),
        placeInput({ ref: "b", name: "Observation deck", latitude: offsetLat(40) }),
      ],
    },
    deps,
  )
  assert.equal(preview.error, null)
  assert.equal(preview.candidates[0]?.importable, true)
  assert.equal(preview.candidates[0]?.cityExists, false)
  assert.equal(preview.candidates[1]?.importable, false)
  assert.match(preview.candidates[1]?.validationError ?? "", /Duplicates Empire State Building/)
}

async function testNonAdminDoesNotWrite() {
  const { deps, calls } = harness()
  deps.places.assertAdministrator = async () => {
    throw new Error("Administrator access is required to import")
  }
  await assert.rejects(
    () => importFictionPlacesUseCase({ fictionSlug: "inception", places: [placeInput()] }, ADMIN_ID, deps),
    /Administrator access is required to import/,
  )
  assert.equal(calls.cities, 0)
  assert.equal(calls.imports, 0)
}

async function testRepoSkipDoesNotAttachImage() {
  const { deps, calls, imageJobs } = harness({ repoSkips: true })
  const [result] = await importFictionPlacesUseCase(
    { fictionSlug: "inception", places: [placeInput()] },
    ADMIN_ID,
    deps,
  )
  assert.equal(result.status, "skipped")
  if (result.status !== "skipped") throw new Error("Expected skipped")
  assert.equal(result.published, false)
  assert.equal(result.reason, "existing_pending_place")
  assert.equal(calls.uploads, 0)
  assert.equal(imageJobs.length, 0)
}

async function testImageDownloadSendsUserAgent() {
  const original = https.request
  let userAgent: string | undefined
  https.request = ((options: https.RequestOptions, callback: (response: IncomingMessage) => void) => {
    const headers = options.headers as Record<string, string | string[] | undefined> | undefined
    const value = headers?.["User-Agent"] ?? headers?.["user-agent"]
    userAgent = Array.isArray(value) ? value[0] : value?.toString()
    const req = new EventEmitter() as ClientRequest
    req.end = () => {
      const incoming = Object.assign(Readable.from([Buffer.from([0xff, 0xd8, 0xff, 0x00])]), {
        statusCode: 200,
        headers: {},
      })
      callback(incoming as IncomingMessage)
      return req
    }
    return req
  }) as typeof https.request
  try {
    const file = await downloadRemoteImageFile(
      "https://upload.wikimedia.org/wikipedia/commons/a/a0/Lincoln.jpg",
      "lincoln.jpg",
      async () => [{ address: "8.8.8.8", family: 4 }],
    )
    assert.equal(userAgent, "fiktionmaps/1.0 (https://fiktions.com)")
    assert.ok(file)
  } finally {
    https.request = original
  }
}

function testImageGuards() {
  assert.equal(imageFormatFromBytes(Buffer.from([0xff, 0xd8, 0xff, 0x00])), "image/jpeg")
  assert.equal(imageFormatFromBytes(Buffer.from("not-an-image")), null)
  assert.equal(isBlockedIpAddress("127.0.0.1"), true)
  assert.equal(isBlockedIpAddress("10.1.1.1"), true)
  assert.equal(isBlockedIpAddress("169.254.169.254"), true)
  assert.equal(isBlockedIpAddress("8.8.8.8"), false)
}

async function testPinnedImageConnection() {
  const dns = await import("node:dns")
  dns.setServers(["1.1.1.1", "8.8.8.8"])
  const [address] = await dns.promises.resolve4("example.com")
  assert.equal(isBlockedIpAddress(address), false)
  const errors: unknown[][] = []
  const warnings: unknown[][] = []
  const originalError = console.error
  const originalWarn = console.warn
  console.error = (...args: unknown[]) => {
    errors.push(args)
  }
  console.warn = (...args: unknown[]) => {
    warnings.push(args)
  }
  try {
    const matched = await downloadRemoteImageFile("https://example.com/", "example.bin", async (hostname) => {
      assert.equal(hostname, "example.com")
      return [{ address, family: 4 }]
    })
    assert.equal(matched, null)
    assert.equal(errors.length, 0)
    assert.equal(warnings.length, 0)

    const pinnedElsewhere = await downloadRemoteImageFile("https://example.com/", "example.bin", async () => {
      return [{ address: "1.1.1.1", family: 4 }]
    })
    assert.equal(pinnedElsewhere, null)
    assert.equal(errors.length, 0)
    assert.match(warnings.map((args) => args.join(" ")).join("\n"), /HTTP 403/)
  } finally {
    console.error = originalError
    console.warn = originalWarn
  }
}

async function main() {
  testAssessment()
  testImageGuards()
  await testImageDownloadSendsUserAgent()
  await testCityResolutionOrder()
  await testImportCreatesThenSkips()
  await testImportDefersImageWithAfter()
  await testImportWithoutImageIsNone()
  await testAttachPlaceImageQueuesPending()
  await testAttachDisambiguatesSharedSlugAcrossFictions()
  await testUnverifiedPlaceDoesNotWrite()
  await testUnpublishedFiction()
  await testNonAdminDoesNotWrite()
  await testPreviewFlagsBatchDuplicate()
  await testRepoSkipDoesNotAttachImage()
  await testPinnedImageConnection()
  console.log("place import checks passed")
}

main()
