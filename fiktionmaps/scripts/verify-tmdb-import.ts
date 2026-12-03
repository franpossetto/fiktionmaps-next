import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import { workAsyncStorage, type WorkStore } from "next/dist/server/app-render/work-async-storage.external"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import type { ContributionsRepositoryPort } from "../src/contributions/domain/contribution.repository"
import {
  importTmdbMoviesUseCase,
  type ImportTmdbMoviesDeps,
} from "../src/fictions/application/import-tmdb-movies.usecase"
import { previewTmdbMoviesUseCase } from "../src/fictions/application/preview-tmdb-movies.usecase"
import type { FictionWithMedia } from "../src/fictions/domain/fiction.entity"
import type { FictionImportRepositoryPort } from "../src/fictions/domain/fiction-import.repository"
import { createClient } from "@supabase/supabase-js"
import { createCatalogMcpServer } from "../src/mcp/register-catalog-tools"
import type { Person } from "../src/persons/domain/person.entity"
import type { TmdbMovieDetails, TmdbTvDetails } from "../src/tmdb/domain/tmdb.types"
import { TmdbProvider } from "../src/tmdb/infrastructure/tmdb.provider"

const ADMIN_ID = "00000000-0000-4000-8000-000000000001"
const FICTION_ID = "00000000-0000-4000-8000-000000000002"
const TV_FICTION_ID = "00000000-0000-4000-8000-000000000003"

function movie(overrides: Partial<TmdbMovieDetails> = {}): TmdbMovieDetails {
  return {
    tmdbId: 671,
    title: "Example",
    originalTitle: "Example",
    overview: "A movie description.",
    releaseDate: "2001-01-01",
    year: 2001,
    runtimeMinutes: 90,
    originalLanguage: "es",
    genres: ["Drama"],
    imdbId: "tt0241527",
    posterPath: "/cover.jpg",
    posterUrl: "https://image.tmdb.org/t/p/w500/cover.jpg",
    backdropPath: null,
    backdropUrl: null,
    posterOriginalUrl: null,
    backdropOriginalUrl: null,
    directors: [],
    ...overrides,
  }
}

function tv(overrides: Partial<TmdbTvDetails> = {}): TmdbTvDetails {
  return {
    tmdbId: 60622,
    title: "Fargo",
    originalTitle: "Fargo",
    overview: "A crime anthology series.",
    firstAirDate: "2014-04-15",
    year: 2014,
    originalLanguage: "en",
    genres: ["Crime", "Drama"],
    imdbId: "tt2802850",
    posterPath: "/cover.jpg",
    posterUrl: "https://image.tmdb.org/t/p/w500/cover.jpg",
    backdropPath: null,
    backdropUrl: null,
    posterOriginalUrl: null,
    backdropOriginalUrl: null,
    creators: [],
    ...overrides,
  }
}

function makePerson(id: string, name: string): Person {
  return {
    id,
    name,
    bio: null,
    photo_url: null,
    birth_year: null,
    nationality: null,
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: "2020-01-01T00:00:00.000Z",
  }
}

type ImportResult = Awaited<ReturnType<FictionImportRepositoryPort["importMovie"]>>

function fixture() {
  const calls = {
    imports: 0,
    contributions: 0,
    uploads: 0,
    roles: [] as Array<"cover" | "banner">,
    personsCreated: 0,
    directorLinks: 0,
    authorUpdates: 0,
    author: null as string | null,
    lastEntries: [] as Array<{ person_id: string; role: string; sort_order?: number }>,
  }
  const personsByName = new Map<string, Person>()
  const saved = new Map<string, ImportResult["fiction"]>()
  const deps: ImportTmdbMoviesDeps = {
    tmdb: {
      getMovie: async (tmdbId) => movie({ tmdbId }),
      getTv: async (tmdbId) => tv({ tmdbId }),
    },
    fictionImportRepo: {
      async importMovie({ tmdbId, data }) {
        calls.imports++
        const key = `${data.type}:${tmdbId}`
        const existing = saved.get(key)
        if (existing) return { created: false, fiction: existing }
        assert.equal(data.content_language, "en")
        if (data.type === "movie") assert.equal(data.original_language, "es")
        const fiction: ImportResult["fiction"] = {
          id: data.type === "tv-series" ? TV_FICTION_ID : FICTION_ID,
          title: data.title,
          slug: data.slug,
          year: data.year,
          active: true,
          status: "approved",
        }
        saved.set(key, fiction)
        return { created: true, fiction }
      },
    },
    contributionsRepo: {
      create: async () => {
        calls.contributions++
        return { contributionId: "contribution-1" }
      },
      approve: async () => true,
    } as unknown as ContributionsRepositoryPort,
    personsRepo: {
      findByNormalizedName: async (name) => personsByName.get(name.trim().toLowerCase()) ?? null,
      create: async (data) => {
        calls.personsCreated++
        const person = makePerson(`person-${calls.personsCreated}`, data.name)
        personsByName.set(data.name.trim().toLowerCase(), person)
        return person
      },
      setForFiction: async (_fictionId, entries) => {
        calls.directorLinks++
        calls.lastEntries = entries.map((entry) => ({
          person_id: entry.person_id,
          role: entry.role,
          sort_order: entry.sort_order,
        }))
      },
    },
    fictionsRepo: {
      update: async (id, data) => {
        calls.authorUpdates++
        calls.author = typeof data.author === "string" ? data.author : null
        return { id } as FictionWithMedia
      },
    },
    downloadImageFile: async () => new File(["image"], "cover.jpg", { type: "image/jpeg" }),
    uploadFictionImage: async ({ fictionId, role }) => {
      // Identity must be committed before any upload starts.
      assert.ok([...saved.values()].some((fiction) => fiction.id === fictionId))
      calls.uploads++
      calls.roles.push(role)
    },
  }
  return { deps, saved, calls, personsByName }
}

async function testRetryAfterCoverFailure() {
  const { deps, saved, calls } = fixture()
  deps.uploadFictionImage = async () => { throw new Error("Storage unavailable") }
  const [first] = await importTmdbMoviesUseCase([671, 671], ADMIN_ID, deps)
  assert.equal(first.status, "created")
  if (first.status !== "created") throw new Error("Expected created")
  assert.equal(first.fictionId, FICTION_ID)
  assert.match(first.warnings[0], /cover failed: Storage unavailable/)
  const [retry] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.equal(retry.status, "skipped")
  assert.equal(saved.size, 1)
  assert.equal(calls.contributions, 1)
}

async function testExistingUnpublishedFiction() {
  const { deps, calls } = fixture()
  deps.fictionImportRepo.importMovie = async ({ imdbId }) => {
    assert.equal(imdbId, "tt0241527")
    return {
      created: false,
      fiction: { id: FICTION_ID, title: "Existing", slug: "existing", year: 2001, active: false, status: "rejected" },
    }
  }
  const [result] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.equal(result.status, "skipped")
  if (result.status !== "skipped") throw new Error("Expected skipped")
  assert.equal(result.published, false)
  assert.equal(result.reason, "existing_unpublished_fiction")
  assert.equal(calls.contributions, 0)
  assert.equal(calls.uploads, 0)
}

async function testPersistenceFailureStopsSideEffects() {
  const { deps, calls } = fixture()
  deps.fictionImportRepo.importMovie = async () => { throw new Error("External ID conflict") }
  const [result] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.deepEqual(result, { tmdbId: 671, status: "error", error: "External ID conflict" })
  assert.equal(calls.contributions, 0)
  assert.equal(calls.uploads, 0)
}

async function testValidationAndPartialBatch() {
  const { deps, saved, calls } = fixture()
  deps.tmdb.getMovie = async (id) => movie({ tmdbId: id, year: id === 1 ? new Date().getFullYear() + 1 : 2001 })
  const results = await importTmdbMoviesUseCase([1, 2], ADMIN_ID, deps)
  assert.deepEqual(results.map((result) => result.status), ["error", "created"])
  assert.equal(calls.imports, 1)
  assert.equal(saved.size, 1)
  await assert.rejects(importTmdbMoviesUseCase([1.2], ADMIN_ID, deps), /positive integer/)
  deps.tmdb.getMovie = async () => movie({ year: null })
  const [missingYear] = await importTmdbMoviesUseCase([3], ADMIN_ID, deps)
  assert.equal(missingYear.status, "error")
  assert.equal(calls.imports, 1)
}

async function testContributionAndDownloadWarnings() {
  const { deps } = fixture()
  deps.contributionsRepo.create = async () => { throw new Error("Contribution unavailable") }
  deps.downloadImageFile = async () => null
  const [result] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.equal(result.status, "created")
  if (result.status !== "created") throw new Error("Expected created")
  assert.equal(result.warnings.length, 2)
  assert.match(result.warnings[0], /contribution failed/)
  assert.match(result.warnings[1], /cover failed/)
}

async function testBannerAndDirectorsOnCreate() {
  const { deps, calls, personsByName } = fixture()
  personsByName.set("david dobkin", makePerson("person-existing", "David Dobkin"))
  const backdropUrl = "https://image.tmdb.org/t/p/w780/wide.jpg"
  deps.tmdb.getMovie = async () => movie({
    tmdbId: 455,
    title: "Wedding Crashers",
    backdropUrl,
    directors: ["David Dobkin", "David Dobkin", "Second Director"],
  })
  const downloads: string[] = []
  deps.downloadImageFile = async (url, fileName) => {
    downloads.push(`${fileName}|${url}`)
    return new File(["image"], fileName, { type: "image/jpeg" })
  }
  const [created] = await importTmdbMoviesUseCase([455], ADMIN_ID, deps)
  assert.equal(created.status, "created")
  if (created.status !== "created") throw new Error("Expected created")
  assert.deepEqual(created.warnings, [])
  assert.deepEqual(calls.roles, ["cover", "banner"])
  assert.deepEqual(downloads, [
    `tmdb-455-cover.jpg|https://image.tmdb.org/t/p/w500/cover.jpg`,
    `tmdb-455-banner.jpg|${backdropUrl}`,
  ])
  assert.equal(calls.personsCreated, 1)
  assert.equal(personsByName.get("david dobkin")?.id, "person-existing")
  assert.equal(calls.directorLinks, 1)
  assert.deepEqual(calls.lastEntries, [
    { person_id: "person-existing", role: "director", sort_order: 0 },
    { person_id: personsByName.get("second director")?.id, role: "director", sort_order: 1 },
  ])
  assert.equal(calls.authorUpdates, 1)
  assert.equal(calls.author, "David Dobkin")

  const [retry] = await importTmdbMoviesUseCase([455], ADMIN_ID, deps)
  assert.equal(retry.status, "skipped")
  assert.equal(calls.uploads, 2)
  assert.equal(calls.directorLinks, 1)
  assert.equal(calls.personsCreated, 1)
  assert.equal(calls.authorUpdates, 1)
}

async function testMissingBackdropAndDirectorStillCreates() {
  const { deps, calls } = fixture()
  deps.tmdb.getMovie = async () => movie({ backdropUrl: null, directors: [] })
  const [result] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.equal(result.status, "created")
  if (result.status !== "created") throw new Error("Expected created")
  assert.deepEqual(result.warnings, [])
  assert.deepEqual(calls.roles, ["cover"])
  assert.equal(calls.directorLinks, 0)
  assert.equal(calls.authorUpdates, 0)
}

async function testBannerAndDirectorFailuresWarn() {
  const { deps, calls } = fixture()
  deps.tmdb.getMovie = async () => movie({
    backdropUrl: "https://image.tmdb.org/t/p/w780/wide.jpg",
    directors: ["David Dobkin", "Second Director"],
  })
  deps.downloadImageFile = async (_url, fileName) => (
    fileName.includes("banner") ? null : new File(["image"], fileName, { type: "image/jpeg" })
  )
  deps.personsRepo.setForFiction = async () => { throw new Error("Credits unavailable") }
  const [failedLink] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps)
  assert.equal(failedLink.status, "created")
  if (failedLink.status !== "created") throw new Error("Expected created")
  assert.equal(calls.roles.includes("cover"), true)
  assert.match(failedLink.warnings.join("\n"), /banner failed: Could not download the backdrop/)
  assert.match(failedLink.warnings.join("\n"), /directors failed: Credits unavailable/)
  assert.equal(calls.authorUpdates, 0)
  assert.equal(calls.personsCreated, 2)

  const unresolved = fixture()
  unresolved.deps.tmdb.getMovie = async () => movie({ tmdbId: 672, directors: ["Nora Ephron"] })
  unresolved.deps.personsRepo.create = async () => null
  const [failedCreate] = await importTmdbMoviesUseCase([672], ADMIN_ID, unresolved.deps)
  assert.equal(failedCreate.status, "created")
  if (failedCreate.status !== "created") throw new Error("Expected created")
  assert.match(failedCreate.warnings.join("\n"), /directors failed: Could not save director Nora Ephron/)
  assert.equal(unresolved.calls.directorLinks, 0)
  assert.equal(unresolved.calls.authorUpdates, 0)

  const unnamed = fixture()
  unnamed.deps.tmdb.getMovie = async () => movie({ tmdbId: 673, directors: ["David Dobkin"] })
  unnamed.deps.fictionsRepo.update = async () => null
  const [failedName] = await importTmdbMoviesUseCase([673], ADMIN_ID, unnamed.deps)
  assert.equal(failedName.status, "created")
  if (failedName.status !== "created") throw new Error("Expected created")
  assert.equal(unnamed.calls.directorLinks, 1)
  assert.match(failedName.warnings.join("\n"), /director name failed/)
}

async function testPreviewIncludesBackdropUrl() {
  const wide = "https://image.tmdb.org/t/p/w780/wide.jpg"
  const deps = {
    tmdb: {
      searchMovies: async () => [
        { ...movie({ backdropUrl: wide }), popularity: 1 },
        { ...movie({ tmdbId: 2, backdropUrl: null }), popularity: 1 },
      ],
      searchTv: async () => [],
    },
    fictionExternalIds: { findActiveFictionByExternalId: async () => null },
  }
  const results = await previewTmdbMoviesUseCase("Wedding Crashers", deps)
  assert.deepEqual(results.map((result) => result.backdropUrl), [wide, null])
}

async function testProviderMapsBackdropAndDirectors() {
  const originalFetch = globalThis.fetch
  const token = process.env.TMDB_ACCESS_TOKEN
  const key = process.env.TMDB_API_KEY
  try {
    delete process.env.TMDB_API_KEY
    process.env.TMDB_ACCESS_TOKEN = "test-token"
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === "/3/search/movie") {
        return Response.json({
          results: [{
            id: 455,
            title: "Wedding Crashers",
            release_date: "2005-07-15",
            overview: "Two guys",
            poster_path: "/poster.jpg",
            backdrop_path: "/wide.jpg",
          }, {
            id: 1,
            title: "No Wide Shot",
            release_date: "2001-01-01",
            poster_path: null,
            backdrop_path: null,
          }],
        })
      }
      if (url.pathname === "/3/movie/455") {
        assert.equal(url.searchParams.get("append_to_response"), "credits")
        assert.equal(url.searchParams.get("language"), "en-US")
        return Response.json({
          id: 455,
          title: "Wedding Crashers",
          release_date: "2005-07-15",
          overview: "Two guys",
          poster_path: "/poster.jpg",
          backdrop_path: "/wide.jpg",
          credits: {
            crew: [
              { name: "David Dobkin", job: "Director" },
              { name: "  ", job: "Director" },
              { name: "David Dobkin", job: "Director" },
              { name: "Someone", job: "Producer" },
              { name: "Second Director", job: "Director" },
              { name: "Helper", job: "Assistant Director" },
            ],
          },
        })
      }
      throw new Error(`Unexpected ${url.pathname}`)
    }
    const provider = new TmdbProvider()
    const hits = await provider.searchMovies("Wedding Crashers")
    assert.equal(hits[0]?.backdropUrl, "https://image.tmdb.org/t/p/w780/wide.jpg")
    assert.equal(hits[0]?.posterUrl, "https://image.tmdb.org/t/p/w500/poster.jpg")
    assert.equal(hits[1]?.backdropUrl, null)
    const details = await provider.getMovie(455)
    assert.equal(details?.backdropUrl, "https://image.tmdb.org/t/p/w780/wide.jpg")
    assert.deepEqual(details?.directors, ["David Dobkin", "Second Director"])
  } finally {
    globalThis.fetch = originalFetch
    if (token === undefined) delete process.env.TMDB_ACCESS_TOKEN
    else process.env.TMDB_ACCESS_TOKEN = token
    if (key === undefined) delete process.env.TMDB_API_KEY
    else process.env.TMDB_API_KEY = key
  }
}

async function testProviderMapsTvCreatorsAndImdb() {
  const originalFetch = globalThis.fetch
  const token = process.env.TMDB_ACCESS_TOKEN
  const key = process.env.TMDB_API_KEY
  try {
    delete process.env.TMDB_API_KEY
    process.env.TMDB_ACCESS_TOKEN = "test-token"
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === "/3/search/tv") {
        return Response.json({
          results: [{
            id: 60622,
            name: "Fargo",
            original_name: "Fargo",
            first_air_date: "2014-04-15",
            overview: "Crime anthology",
            poster_path: "/poster.jpg",
            backdrop_path: "/wide.jpg",
          }],
        })
      }
      if (url.pathname === "/3/tv/60622") {
        assert.equal(url.searchParams.get("append_to_response"), "credits,external_ids")
        return Response.json({
          id: 60622,
          name: "Fargo",
          original_name: "Fargo",
          first_air_date: "2014-04-15",
          overview: "Crime anthology",
          poster_path: "/poster.jpg",
          backdrop_path: "/wide.jpg",
          created_by: [
            { name: "Noah Hawley" },
            { name: "  " },
            { name: "Noah Hawley" },
            { name: "Second Creator" },
          ],
          external_ids: { imdb_id: "tt2802850" },
        })
      }
      if (url.pathname === "/3/tv/999") {
        return new Response(null, { status: 404 })
      }
      throw new Error(`Unexpected ${url.pathname}`)
    }
    const provider = new TmdbProvider()
    const hits = await provider.searchTv("Fargo")
    assert.equal(hits[0]?.title, "Fargo")
    assert.equal(hits[0]?.year, 2014)
    assert.equal(hits[0]?.backdropUrl, "https://image.tmdb.org/t/p/w780/wide.jpg")
    const details = await provider.getTv(60622)
    assert.equal(details?.imdbId, "tt2802850")
    assert.deepEqual(details?.creators, ["Noah Hawley", "Second Creator"])
    assert.equal(await provider.getTv(999), null)
  } finally {
    globalThis.fetch = originalFetch
    if (token === undefined) delete process.env.TMDB_ACCESS_TOKEN
    else process.env.TMDB_ACCESS_TOKEN = token
    if (key === undefined) delete process.env.TMDB_API_KEY
    else process.env.TMDB_API_KEY = key
  }
}

async function testTvImportCreatorsAndSameIdAsMovie() {
  const { deps, calls, saved } = fixture()
  const importCalls: Array<{ tmdbId: number; type: string; duration_sec: number | null }> = []
  deps.fictionImportRepo.importMovie = async ({ tmdbId, data }) => {
    importCalls.push({ tmdbId, type: data.type, duration_sec: data.duration_sec })
    const key = `${data.type}:${tmdbId}`
    const existing = saved.get(key)
    if (existing) return { created: false, fiction: existing }
    const fiction: ImportResult["fiction"] = {
      id: data.type === "tv-series" ? TV_FICTION_ID : FICTION_ID,
      title: data.title,
      slug: data.slug,
      year: data.year,
      active: true,
      status: "approved",
    }
    saved.set(key, fiction)
    return { created: true, fiction }
  }
  deps.tmdb.getMovie = async () => movie({ tmdbId: 671, directors: ["David Dobkin"] })
  deps.tmdb.getTv = async () => tv({
    tmdbId: 671,
    creators: ["Noah Hawley", "Noah Hawley"],
    backdropUrl: "https://image.tmdb.org/t/p/w780/wide.jpg",
  })

  const [movieResult] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps, "movie")
  assert.equal(movieResult.status, "created")
  if (movieResult.status !== "created") throw new Error("Expected movie created")
  assert.equal(movieResult.fictionId, FICTION_ID)
  assert.equal(calls.lastEntries.length, 1)
  assert.equal(calls.lastEntries[0]?.role, "director")

  const [tvResult] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps, "tv")
  assert.equal(tvResult.status, "created")
  if (tvResult.status !== "created") throw new Error("Expected TV created")
  assert.equal(tvResult.fictionId, TV_FICTION_ID)
  assert.equal(tvResult.year, 2014)
  assert.deepEqual(importCalls, [
    { tmdbId: 671, type: "movie", duration_sec: 5400 },
    { tmdbId: 671, type: "tv-series", duration_sec: null },
  ])
  assert.equal(saved.size, 2)
  assert.equal(calls.lastEntries.length, 1)
  assert.equal(calls.lastEntries[0]?.role, "creator")
  assert.equal(calls.author, "Noah Hawley")
  assert.equal(calls.roles.filter((role) => role === "banner").length, 1)

  const [tvRetry] = await importTmdbMoviesUseCase([671], ADMIN_ID, deps, "tv")
  assert.equal(tvRetry.status, "skipped")
  assert.equal(saved.size, 2)
}

async function testPreviewValidationAndReadFailure() {
  const deps = {
    tmdb: {
      searchMovies: async () => [
        { ...movie(), popularity: 1 },
        { ...movie({ tmdbId: 2, year: new Date().getFullYear() + 1 }), popularity: 1 },
        { ...movie({ tmdbId: 3, year: null }), popularity: 1 },
      ],
      searchTv: async () => [
        { ...movie({ tmdbId: 60622, year: 2014, title: "Fargo" }), popularity: 1 },
        { ...movie({ tmdbId: 2, year: null, title: "Missing Year" }), popularity: 1 },
      ],
    },
    fictionExternalIds: { findActiveFictionByExternalId: async () => null },
  }
  const results = await previewTmdbMoviesUseCase("Example", deps)
  assert.deepEqual(results.map((result) => result.importable), [true, false, false])
  const tvResults = await previewTmdbMoviesUseCase("Fargo", deps, 20, "tv")
  assert.deepEqual(tvResults.map((result) => result.importable), [true, false])
  assert.equal(tvResults[1]?.validationError, "Series is missing a first air year")
  deps.fictionExternalIds.findActiveFictionByExternalId = async () => { throw new Error("Database unavailable") }
  await assert.rejects(previewTmdbMoviesUseCase("Example", deps), /Database unavailable/)
}

async function testProviderErrors() {
  const originalFetch = globalThis.fetch
  const token = process.env.TMDB_ACCESS_TOKEN
  const key = process.env.TMDB_API_KEY
  try {
    delete process.env.TMDB_ACCESS_TOKEN
    delete process.env.TMDB_API_KEY
    const provider = new TmdbProvider()
    await assert.rejects(provider.searchMovies("Example"), /not configured/)
    process.env.TMDB_ACCESS_TOKEN = "test-token"
    for (const [status, message] of [[401, /credentials/], [429, /rate limit/], [500, /HTTP 500/]] as const) {
      globalThis.fetch = async () => new Response(null, { status })
      await assert.rejects(provider.searchMovies("Example"), message)
      await assert.rejects(provider.getMovie(671), message)
    }
    globalThis.fetch = async () => new Response(null, { status: 404 })
    assert.equal(await provider.getMovie(671), null)
    assert.equal(await provider.getTv(60622), null)
    await assert.rejects(provider.searchMovies("Example"), /HTTP 404/)
    await assert.rejects(provider.searchTv("Example"), /HTTP 404/)
    globalThis.fetch = async () => { throw new Error("Simulated timeout") }
    await assert.rejects(provider.searchMovies("Example"), /network error or timeout/)
    globalThis.fetch = async () => Response.json({ results: [] })
    assert.deepEqual(await provider.searchMovies("Example"), [])
    assert.deepEqual(await provider.searchTv("Example"), [])
    globalThis.fetch = async () => Response.json({})
    await assert.rejects(provider.searchMovies("Example"), /invalid search response/)
    await assert.rejects(provider.getMovie(671), /invalid movie details/)
    await assert.rejects(provider.getTv(60622), /invalid TV details/)
  } finally {
    globalThis.fetch = originalFetch
    if (token === undefined) delete process.env.TMDB_ACCESS_TOKEN
    else process.env.TMDB_ACCESS_TOKEN = token
    if (key === undefined) delete process.env.TMDB_API_KEY
    else process.env.TMDB_API_KEY = key
  }
}

async function testAuthenticatedMcpImportAndRouteInvalidation() {
  const env = {
    TMDB_ACCESS_TOKEN: "test-tmdb-token",
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
  }
  const previousEnv = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
  Object.assign(process.env, env)
  const originalFetch = globalThis.fetch
  let persisted = false
  let missingMigration = false
  let contributionCount = 0
  const fiction = { id: FICTION_ID, slug: "example", title: "Example", year: 2001, active: true, status: "approved" }
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.hostname === "api.themoviedb.org" && url.pathname === "/3/movie/671") {
      return Response.json({ id: 671, title: "Example", overview: "Description", release_date: "2001-01-01", imdb_id: "tt0241527" })
    }
    if (url.hostname === "api.themoviedb.org" && url.pathname === "/3/tv/671") {
      return Response.json({
        id: 671,
        name: "Example Series",
        overview: "Series description",
        first_air_date: "2014-04-15",
        created_by: [],
        external_ids: { imdb_id: "tt2802850" },
      })
    }
    assert.equal(url.hostname, "supabase.test", "Unexpected outbound request")
    if (url.pathname === "/rest/v1/rpc/import_tmdb_movie") {
      if (missingMigration) return Response.json({ code: "PGRST202", message: "Function not found" }, { status: 404 })
      const body = await request.json()
      assert.equal(body.p_tmdb_id, "671")
      assert.equal("p_admin_user_id" in body, false)
      if (body.p_data?.type === "tv-series") {
        assert.equal(body.p_imdb_id, "tt2802850")
        assert.equal(body.p_data.duration_sec, null)
        const tvFiction = {
          id: TV_FICTION_ID,
          slug: "example-series",
          title: "Example Series",
          year: 2014,
          active: true,
          status: "approved",
        }
        const created = !persisted
        persisted = true
        return Response.json({ created, fiction: tvFiction })
      }
      assert.equal(body.p_imdb_id, "tt0241527")
      const created = !persisted
      persisted = true
      return Response.json({ created, fiction })
    }
    if (url.pathname === "/rest/v1/contributions") {
      if (request.method === "POST") {
        contributionCount++
        assert.equal(persisted, true)
        return Response.json({ id: "contribution-1" })
      }
      if (request.method === "GET") {
        return Response.json({
          id: "contribution-1", status: "pending", type: "create_fiction",
          entity_type: "fiction", entity_id: FICTION_ID, user_id: ADMIN_ID,
        })
      }
      if (request.method === "PATCH") return new Response(null, { status: 204 })
    }
    if (url.pathname === "/rest/v1/fictions" && request.method === "PATCH") {
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/rest/v1/profiles") {
      if (request.method === "GET") return Response.json({ fpp_total: 0 })
      if (request.method === "PATCH") return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected mocked request: ${request.method} ${url.pathname}`)
  }
  const server = createCatalogMcpServer({
    supabase: createClient("https://supabase.test", "test-anon-key", { auth: { persistSession: false, autoRefreshToken: false } }),
    userId: ADMIN_ID,
  })
  const client = new Client({ name: "verify-tmdb-route", version: "0.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const store = { page: "/api/mcp/route", route: "/api/mcp", incrementalCache: {} } as WorkStore
  try {
    await workAsyncStorage.run(store, async () => {
      await server.connect(serverTransport)
      await client.connect(clientTransport)
      for (const expectedStatus of ["created", "skipped"]) {
        const result = await client.callTool({ name: "import_tmdb_movies", arguments: { tmdbIds: [671] } })
        assert.notEqual(result.isError, true, JSON.stringify(result))
        const content = result.content as Array<{ text: string }>
        const payload = JSON.parse(content[0].text)
        assert.equal(payload.success, true)
        assert.equal(payload.type, "movie")
        assert.equal(payload.results[0].status, expectedStatus)
        assert.equal(payload.results[0].fictionId, FICTION_ID)
        if (expectedStatus === "created") assert.deepEqual(payload.results[0].warnings, [])
      }
      persisted = false
      const tvCreated = await client.callTool({
        name: "import_tmdb_movies",
        arguments: { tmdbIds: [671], type: "tv" },
      })
      assert.notEqual(tvCreated.isError, true, JSON.stringify(tvCreated))
      const tvPayload = JSON.parse((tvCreated.content as Array<{ text: string }>)[0].text)
      assert.equal(tvPayload.success, true)
      assert.equal(tvPayload.type, "tv")
      assert.equal(tvPayload.results[0].status, "created")
      assert.equal(tvPayload.results[0].fictionId, TV_FICTION_ID)

      missingMigration = true
      const result = await client.callTool({ name: "import_tmdb_movies", arguments: { tmdbIds: [671] } })
      const payload = JSON.parse((result.content as Array<{ text: string }>)[0].text)
      assert.equal(payload.success, false)
      assert.equal(payload.failed, 1)
      assert.match(payload.results[0].error, /084_import_tmdb_fiction.sql/)
    })
    assert.equal(contributionCount, 2)
    assert.deepEqual(store.pendingRevalidatedTags, [
      { tag: "fictions", profile: { expire: 0 } },
      { tag: "contributions", profile: { expire: 0 } },
      { tag: "profiles", profile: { expire: 0 } },
      { tag: "persons", profile: { expire: 0 } },
    ])
  } finally {
    await client.close()
    await server.close()
    globalThis.fetch = originalFetch
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

async function main() {
  await testRetryAfterCoverFailure()
  await testExistingUnpublishedFiction()
  await testPersistenceFailureStopsSideEffects()
  await testValidationAndPartialBatch()
  await testContributionAndDownloadWarnings()
  await testBannerAndDirectorsOnCreate()
  await testMissingBackdropAndDirectorStillCreates()
  await testBannerAndDirectorFailuresWarn()
  await testPreviewIncludesBackdropUrl()
  await testProviderMapsBackdropAndDirectors()
  await testProviderMapsTvCreatorsAndImdb()
  await testTvImportCreatorsAndSameIdAsMovie()
  await testPreviewValidationAndReadFailure()
  await testProviderErrors()
  await testAuthenticatedMcpImportAndRouteInvalidation()
  console.log("TMDB import checks passed (mocked persistence/provider; no database writes)")
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
