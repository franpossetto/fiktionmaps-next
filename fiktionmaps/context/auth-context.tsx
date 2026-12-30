"use client"

import React, { createContext, useContext, useState, useCallback, useEffect } from "react"
import { isChunkLike } from "@supabase/ssr"
import {
  signInAction,
  signUpAction,
  signOutAction,
  getSessionBootstrapAction,
} from "@/lib/actions/auth/auth.actions"
import {
  getCurrentUserProfileAction,
  completeOnboardingAction,
} from "@/src/users/infrastructure/next/user.actions"
import { isStaffUserRole, isContributorUserRole } from "@/src/users/domain/user.roles"

const SESSION_BOOTSTRAP_TIMEOUT_MS = 10_000

/** UI freshness check only. Keep this snapshot local to the pending request. */
function readSessionCookies(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) return null

  try {
    const project = new URL(url).hostname.split(".")[0]
    if (!project) return null
    const key = `sb-${project}-auth-token`
    return document.cookie
      .split(";")
      .map((cookie) => cookie.trim())
      .filter((cookie) => isChunkLike(cookie.split("=", 1)[0], key))
      .sort()
      .join(";")
  } catch {
    // Unknown cookie state: keep the server check instead of assuming anonymous.
    return null
  }
}

export interface User {
  id: string
  email: string
  name: string
  avatar?: string
}

export interface UserPreferences {
  genres: string[]
  fictions: string[]
  interests: string[]
  cities: string[]
  avatar?: string
}

interface AuthContextType {
  user: User | null
  isAdmin: boolean
  /** Admin or moderator — can access staff `/contributions` (distinct from full dashboard admin). */
  isStaffModerator: boolean
  /** Contributor, moderator, or admin — can access experimental features (e.g. AI wizards). */
  isContributor: boolean
  isLoading: boolean
  isAuthReady: boolean
  needsOnboarding: boolean
  preferences: UserPreferences | null
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, name: string) => Promise<void>
  logout: () => void
  completeOnboarding: (prefs: UserPreferences) => Promise<void>
  /** Keep session preferences in sync after profile photo upload. */
  setAvatarPreference: (avatarUrl: string) => void
}

function authUserToUser(
  data: {
    id: string
    email: string
    display_name?: string | null
    full_name?: string | null
  },
  name?: string
): User {
  const displayName =
    name ?? data.display_name ?? data.full_name ?? data.email.split("@")[0] ?? ""
  return {
    id: data.id,
    email: data.email,
    name: displayName,
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isStaffModerator, setIsStaffModerator] = useState(false)
  const [isContributor, setIsContributor] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isAuthReady, setIsAuthReady] = useState(false)
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
  const [preferences, setPreferences] = useState<UserPreferences | null>(null)

  useEffect(() => {
    let session = readSessionCookies()
    if (session === "") {
      setIsAuthReady(true)
      return
    }

    let active = true
    const timer = window.setTimeout(finish, SESSION_BOOTSTRAP_TIMEOUT_MS)

    function cancel() {
      active = false
      session = null
      window.clearTimeout(timer)
    }

    function finish() {
      if (!active) return
      cancel()
      setIsAuthReady(true)
    }

    async function init() {
      if (!active) return
      let bootstrap
      try {
        bootstrap = await getSessionBootstrapAction()
      } catch {
        // A transport failure must leave the initial guest state usable.
        return
      }
      if (!active || session !== readSessionCookies()) return

      if (bootstrap.user) {
        setUser(authUserToUser(bootstrap.user))
        const profile = bootstrap.profile
        setNeedsOnboarding(profile ? !profile.onboardingCompleted : true)
        const admin = profile?.role === "admin"
        setIsAdmin(Boolean(admin))
        setIsStaffModerator(profile ? isStaffUserRole(profile.role) : false)
        setIsContributor(profile ? isContributorUserRole(profile.role) : false)
        if (process.env.NODE_ENV === "development") {
          console.info("[auth] profile role → isAdmin", profile?.role, admin)
        }
      } else {
        setIsAdmin(false)
        setIsStaffModerator(false)
        setIsContributor(false)
      }
    }

    // Strict Mode cleans up its first effect before this microtask runs.
    queueMicrotask(() => {
      void init().finally(finish)
    })
    return cancel
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true)
    try {
      const result = await signInAction(email, password)
      if (result.error) throw new Error(result.error)
      if (result.data) {
        setUser(authUserToUser(result.data))
        const profileResult = await getCurrentUserProfileAction()
        setNeedsOnboarding(profileResult.data ? !profileResult.data.onboardingCompleted : true)
        const admin = profileResult.data?.role === "admin"
        setIsAdmin(admin)
        const staff = profileResult.data ? isStaffUserRole(profileResult.data.role) : false
        setIsStaffModerator(staff)
        const contributor = profileResult.data ? isContributorUserRole(profileResult.data.role) : false
        setIsContributor(contributor)
        if (process.env.NODE_ENV === "development") {
          console.info("[auth] profile role → isAdmin", profileResult.data?.role, admin)
        }
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const signup = useCallback(async (email: string, password: string, name: string) => {
    setIsLoading(true)
    try {
      const result = await signUpAction(email, password, name.trim() || null)
      if (result.error) throw new Error(result.error)
      if (result.data) {
        setUser(authUserToUser(result.data, name.trim() || undefined))
        setNeedsOnboarding(true)
        setIsAdmin(false)
        setIsStaffModerator(false)
        setIsContributor(false)
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    await signOutAction()
    setUser(null)
    setIsAdmin(false)
    setIsStaffModerator(false)
    setIsContributor(false)
    setNeedsOnboarding(false)
    setPreferences(null)
    window.location.href = "/login"
  }, [])

  const completeOnboarding = useCallback(async (prefs: UserPreferences) => {
    const result = await completeOnboardingAction({
      avatar: prefs.avatar,
      interests: prefs.interests,
      fictions: prefs.fictions,
    })
    if (result.error) throw new Error(result.error)
    setPreferences(prefs)
    setNeedsOnboarding(false)
    if (prefs.avatar) {
      setUser((current) =>
        current ? { ...current, avatar: prefs.avatar } : current
      )
    }
  }, [])

  const setAvatarPreference = useCallback((avatarUrl: string) => {
    setPreferences((current) =>
      current
        ? { ...current, avatar: avatarUrl }
        : {
            genres: [],
            fictions: [],
            interests: [],
            cities: [],
            avatar: avatarUrl,
          }
    )
    setUser((current) => (current ? { ...current, avatar: avatarUrl } : current))
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        isStaffModerator,
        isContributor,
        isLoading,
        isAuthReady,
        needsOnboarding,
        preferences,
        login,
        signup,
        logout,
        completeOnboarding,
        setAvatarPreference,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth must be used within an AuthProvider")
  return context
}
