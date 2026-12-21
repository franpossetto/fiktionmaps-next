import assert from "node:assert/strict"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import type { Fiction, FictionWithMedia } from "../src/fictions/domain/fiction.entity"
import { getPublicFictionByIdUseCase } from "../src/fictions/application/get-public-fiction-by-id.usecase"
import { getPublicFictionBySlugUseCase } from "../src/fictions/application/get-public-fiction-by-slug.usecase"
import { searchPublicCatalogUseCase } from "../src/places/application/search-public-catalog.usecase"
import type { PublicCatalogPlaceMatch } from "../src/places/domain/public-catalog-search"
import { listPublicScenesUseCase } from "../src/scenes/application/list-public-scenes.usecase"
import type { Scene } from "../src/scenes/domain/scene.entity"
import { createClient } from "@supabase/supabase-js"
import { handleMcp } from "../src/mcp/http"
import { CATALOG_TOOL_NAMES, createCatalogMcpServer } from "../src/mcp/register-catalog-tools"
import { repairCatalogImageUseCase } from "../src/asset-images/application/repair-catalog-image.usecase"

function fiction(overrides: Partial<Fiction> = {}): Fiction {
  return {
    id: "fic-1",
    title: "Inception",
    type: "movie",
    year: 2010,
    author: null,
    genre: "thriller",
    description: "A dream heist.",
    active: true,
    slug: "inception",
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: "2020-01-01T00:00:00.000Z",
    ...overrides,
  }
}

function place(overrides: Partial<PublicCatalogPlaceMatch> = {}): PublicCatalogPlaceMatch {
  return {
    placeId: "place-1",
    placeName: "Empire State Building",
    placeSlug: "empire-state-building",
    description: "The deck.",
    lat: 40.7,
    lng: -73.9,
    cityName: "New York",
    country: "United States",
    fictionId: "fic-1",
    fictionTitle: "Inception",
    fictionSlug: "inception",
    fictionYear: 2010,
    fictionType: "movie",
    fictionDescription: "A dream heist.",
    ...overrides,
  }
}

function scene(id: string, fictionId: string): Scene {
  return {
    id,
    fictionId,
    places: [],
    title: id,
    description: "",
    sortOrder: 0,
    active: true,
    videoUrl: null,
    previewUrl: null,
  }
}

async function testSearchRanking() {
  const empire = place()
  const parisCafe = place({
    placeId: "place-paris",
    placeName: "Cafe de Flore",
    placeSlug: "cafe-de-flore",
    cityName: "Paris",
    country: "France",
    fictionId: "fic-paris",
    fictionTitle: "Midnight in Paris",
    fictionSlug: "midnight-in-paris",
    fictionYear: 2011,
    fictionDescription: "Walks in Paris.",
  })
  const titleOnly = fiction({ id: "fic-title", title: "The Empire Strikes Back", slug: "empire" })

  const hits = await searchPublicCatalogUseCase("empire", {
    places: {
      async searchApprovedActiveByName() {
        return [empire, parisCafe]
      },
      async searchApprovedActiveByCityName() {
        return [empire, parisCafe]
      },
    },
    fictions: {
      async searchApprovedActiveByTitle() {
        return [fiction(), titleOnly]
      },
    },
  })

  assert.deepEqual(
    hits.map((hit) => (hit.kind === "place" ? `${hit.match}:${hit.placeId}` : `${hit.match}:${hit.fictionId}`)),
    [
      "place_name:place-1",
      "place_name:place-paris",
      "fiction_title:fic-1",
      "fiction_title:fic-title",
      "city:fic-paris",
    ],
  )
  assert.equal(hits.some((hit) => !("kind" in hit)), false)
  assert.equal(
    hits.some((hit) => hit.kind === "place" && hit.placeId === "place-1" && hit.match !== "place_name"),
    false,
  )
}

async function testSearchGlobalLimit() {
  const places = Array.from({ length: 20 }, (_, index) =>
    place({ placeId: `p-${index}`, placeName: `Place ${index}`, placeSlug: `place-${index}` }),
  )
  const hits = await searchPublicCatalogUseCase("place", {
    places: {
      async searchApprovedActiveByName() {
        return places
      },
      async searchApprovedActiveByCityName() {
        return [place({ placeId: "city-only", placeName: "Somewhere", fictionId: "fic-city" })]
      },
    },
    fictions: {
      async searchApprovedActiveByTitle() {
        return [fiction({ id: "fic-extra", title: "Extra" })]
      },
    },
  })
  assert.equal(hits.length, 20)
  assert.ok(hits.every((hit) => hit.kind === "place" && hit.match === "place_name"))
}

async function testSearchEmptyQuerySkipsRepos() {
  const hits = await searchPublicCatalogUseCase("   ", {
    places: {
      async searchApprovedActiveByName() {
        throw new Error("should not query")
      },
      async searchApprovedActiveByCityName() {
        throw new Error("should not query")
      },
    },
    fictions: {
      async searchApprovedActiveByTitle() {
        throw new Error("should not query")
      },
    },
  })
  assert.deepEqual(hits, [])
}

async function testInactiveFictionBySlugAndId() {
  const hidden = { ...fiction({ id: "hidden", active: false, slug: "hidden" }), } satisfies FictionWithMedia
  const slugResult = await getPublicFictionBySlugUseCase("hidden", {
    async getBySlug() {
      return hidden
    },
    async isApprovedActiveFiction() {
      return false
    },
  })
  assert.equal(slugResult, null)

  let getByIdCalls = 0
  const idResult = await getPublicFictionByIdUseCase("hidden", {
    async getById() {
      getByIdCalls += 1
      return hidden
    },
    async isApprovedActiveFiction() {
      return false
    },
  })
  assert.equal(idResult, null)
  assert.equal(getByIdCalls, 0)
}

async function testScenesRequireApprovedActiveFiction() {
  let listCalls = 0
  const scenes = await listPublicScenesUseCase(
    { placeId: "place-1" },
    {
      scenes: {
        async list() {
          listCalls += 1
          return [scene("s-visible", "fic-visible"), scene("s-hidden", "fic-hidden")]
        },
      },
      fictions: {
        async isApprovedActiveFiction(id) {
          return id === "fic-visible"
        },
      },
    },
  )
  assert.deepEqual(
    scenes.map((row) => row.id),
    ["s-visible"],
  )

  const hidden = await listPublicScenesUseCase(
    { fictionId: "fic-hidden" },
    {
      scenes: {
        async list() {
          listCalls += 1
          return [scene("s-hidden", "fic-hidden")]
        },
      },
      fictions: {
        async isApprovedActiveFiction() {
          return false
        },
      },
    },
  )
  assert.deepEqual(hidden, [])
  assert.equal(listCalls, 1)
}

function repairDeps(options: {
  tmdbIds?: { provider: string; externalId: string }[]
  backdropMissing?: boolean
  failUrls?: string[]
  onSchedule?: () => void
  onLoad?: (url: string, entityType: string) => void
}) {
  const unused = async () => {
    throw new Error("should not be called")
  }
  const backdrop = options.backdropMissing ? null : "https://image.tmdb.org/t/p/w780/backdrop.jpg"
  const backdropOriginal = options.backdropMissing ? null : "https://image.tmdb.org/t/p/original/backdrop.jpg"
  const tmdbDetails = {
    posterUrl: "https://image.tmdb.org/t/p/w500/poster.jpg",
    backdropUrl: backdrop,
    posterOriginalUrl: "https://image.tmdb.org/t/p/original/poster.jpg",
    backdropOriginalUrl: backdropOriginal,
  }
  return {
    fictions: {
      async getBySlug() {
        return fiction() satisfies FictionWithMedia
      },
    },
    places: {
      assertAdministrator: async () => undefined,
      findByFictionIdAndSlug: async () => ({ id: "place-1", slug: "empire-state-building", name: "Empire State Building" }),
    },
    externalIds: {
      async listForFiction() {
        return options.tmdbIds ?? []
      },
    },
    tmdb: {
      getMovie: async () => tmdbDetails as never,
      getTv: async () => tmdbDetails as never,
    },
    loadImage: async (url: string, entityType: string) => {
      options.onLoad?.(url, entityType)
      if (options.failUrls?.includes(url)) throw new Error("File is too large")
      return new File([new Uint8Array([1])], "x.jpg")
    },
    uploadAllVariants: unused,
    schedule: () => options.onSchedule?.(),
  }
}

async function testRepairImageUsesTmdbOriginals() {
  let scheduled = 0
  const loaded: string[] = []
  const result = await repairCatalogImageUseCase(
    { fictionSlug: "inception" },
    repairDeps({
      tmdbIds: [{ provider: "tmdb", externalId: "27205" }],
      onSchedule: () => {
        scheduled += 1
      },
      onLoad: (url) => loaded.push(url),
    }),
  )
  assert.deepEqual(
    result.targets.map((target) => `${target.role}:${target.status}:${"source" in target ? target.source : ""}`),
    ["cover:queued:tmdb-original", "banner:queued:tmdb-original"],
  )
  assert.deepEqual(loaded, [
    "https://image.tmdb.org/t/p/original/poster.jpg",
    "https://image.tmdb.org/t/p/original/backdrop.jpg",
  ])
  assert.equal(scheduled, 1)
}

async function testRepairImageFallsBackOnlyWhenOriginalFails() {
  const loaded: string[] = []
  const result = await repairCatalogImageUseCase(
    { fictionSlug: "inception", role: "banner" },
    repairDeps({
      tmdbIds: [{ provider: "tmdb", externalId: "27205" }],
      failUrls: ["https://image.tmdb.org/t/p/original/backdrop.jpg"],
      onLoad: (url) => loaded.push(url),
    }),
  )
  const target = result.targets[0]
  assert.equal(target?.status, "queued")
  assert.equal(target && "source" in target ? target.source : null, "tmdb-fallback")
  assert.deepEqual(loaded, [
    "https://image.tmdb.org/t/p/original/backdrop.jpg",
    "https://image.tmdb.org/t/p/w780/backdrop.jpg",
  ])
}

async function testRepairImageReportsBothFailures() {
  const result = await repairCatalogImageUseCase(
    { fictionSlug: "inception", role: "banner" },
    repairDeps({
      tmdbIds: [{ provider: "tmdb", externalId: "27205" }],
      failUrls: [
        "https://image.tmdb.org/t/p/original/backdrop.jpg",
        "https://image.tmdb.org/t/p/w780/backdrop.jpg",
      ],
    }),
  )
  const target = result.targets[0]
  assert.equal(target?.status, "error")
  assert.match(target && "error" in target ? target.error : "", /tmdb-original.*tmdb-fallback/)
}

async function testRepairImageReportsMissingTmdbBackdrop() {
  const result = await repairCatalogImageUseCase(
    { fictionSlug: "inception" },
    repairDeps({ tmdbIds: [{ provider: "tmdb", externalId: "27205" }], backdropMissing: true }),
  )
  assert.equal(result.targets.find((target) => target.role === "cover")?.status, "queued")
  assert.equal(result.targets.find((target) => target.role === "banner")?.status, "error")
}

async function testRepairImageNeedsTmdbIdOrUrl() {
  await assert.rejects(repairCatalogImageUseCase({ fictionSlug: "inception" }, repairDeps({})))
}

async function testRepairImageUsesGivenUrl() {
  const loaded: string[] = []
  const result = await repairCatalogImageUseCase(
    { fictionSlug: "inception", role: "banner", imageUrl: "https://example.com/banner.jpg" },
    repairDeps({ onLoad: (url) => loaded.push(url) }),
  )
  assert.equal(result.targets.length, 1)
  assert.equal(result.targets[0]?.status, "queued")
  assert.deepEqual(loaded, ["https://example.com/banner.jpg"])
}

async function testRepairImagePlaceNeedsUrl() {
  await assert.rejects(
    repairCatalogImageUseCase(
      { fictionSlug: "inception", placeSlug: "empire-state-building" },
      repairDeps({}),
    ),
  )
  await assert.rejects(
    repairCatalogImageUseCase(
      { fictionSlug: "inception", placeSlug: "empire-state-building", role: "cover", imageUrl: "https://example.com/p.jpg" },
      repairDeps({}),
    ),
  )
  const ok = await repairCatalogImageUseCase(
    { fictionSlug: "inception", placeSlug: "empire-state-building", imageUrl: "https://example.com/p.jpg" },
    repairDeps({}),
  )
  assert.equal(ok.targets[0]?.status, "queued")
}

async function testStatelessMcpRefusesLongLivedStreams() {
  for (const method of ["GET", "DELETE"] as const) {
    const response = await handleMcp(new Request("https://fiktions.com/api/mcp", { method }))
    assert.equal(response.status, 405)
    assert.equal(response.headers.get("allow"), "POST, OPTIONS")
    const body = (await response.json()) as { error?: { message?: string } }
    assert.equal(body.error?.message, "Method not allowed.")
  }

  const metadata = await handleMcp(
    new Request("https://fiktions.com/api/mcp/oauth-protected-resource", { method: "GET" }),
  )
  assert.notEqual(metadata.status, 405)
}

async function testRegisteredToolsIncludeCatalogAndTmdb() {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const server = createCatalogMcpServer({
    supabase: createClient("https://example.com", "public-anon-key", { auth: { persistSession: false, autoRefreshToken: false } }),
    userId: "00000000-0000-4000-8000-000000000001",
  })
  await server.connect(serverTransport)
  const client = new Client({ name: "verify-catalog-mcp", version: "0.0.0" })
  await client.connect(clientTransport)
  const listed = await client.listTools()
  const names = listed.tools.map((tool) => tool.name).sort()
  assert.deepEqual(names, [...CATALOG_TOOL_NAMES].sort())
  assert.ok(names.includes("preview_tmdb_movies"))
  assert.ok(names.includes("import_tmdb_movies"))
  assert.ok(names.includes("preview_fiction_places"))
  assert.ok(names.includes("import_fiction_places"))
  assert.ok(names.includes("attach_place_image"))
  assert.ok(names.includes("repair_image"))
  await client.close()
  await server.close()
}

async function main() {
  await testSearchRanking()
  await testSearchGlobalLimit()
  await testSearchEmptyQuerySkipsRepos()
  await testInactiveFictionBySlugAndId()
  await testScenesRequireApprovedActiveFiction()
  await testRepairImageUsesTmdbOriginals()
  await testRepairImageFallsBackOnlyWhenOriginalFails()
  await testRepairImageReportsBothFailures()
  await testRepairImageReportsMissingTmdbBackdrop()
  await testRepairImageNeedsTmdbIdOrUrl()
  await testRepairImageUsesGivenUrl()
  await testRepairImagePlaceNeedsUrl()
  await testStatelessMcpRefusesLongLivedStreams()
  await testRegisteredToolsIncludeCatalogAndTmdb()
  console.log("catalog mcp checks passed")
}

main()
