/**
 * Single source of truth for Supabase database types.
 * Used by: lib/supabase (server + client), middleware, modules/users adapters.
 *
 * Regenerate with:  npm run gen:types
 * Requires:         supabase CLI + running local instance (supabase start)
 *
 * Until auto-generation is set up, this file is maintained manually to match
 * the migration SQL in supabase/migrations/. Once you run `supabase gen types
 * typescript --local`, the CLI output replaces this file entirely.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          username: string | null
          full_name: string | null
          avatar_url: string | null
          bio: string | null
          gender: string | null
          phone: string | null
          date_of_birth: string | null
          onboarding_completed: boolean
          role: string
          fpp_total: number
          level: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          username?: string | null
          full_name?: string | null
          avatar_url?: string | null
          bio?: string | null
          gender?: string | null
          phone?: string | null
          date_of_birth?: string | null
          onboarding_completed?: boolean
          role?: string
          fpp_total?: number
          level?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          username?: string | null
          full_name?: string | null
          avatar_url?: string | null
          bio?: string | null
          gender?: string | null
          phone?: string | null
          date_of_birth?: string | null
          onboarding_completed?: boolean
          role?: string
          fpp_total?: number
          level?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      fiction_external_ids: {
        Row: {
          id: string
          fiction_id: string
          provider: string
          external_id: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          fiction_id: string
          provider: string
          external_id: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          fiction_id?: string
          provider?: string
          external_id?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiction_external_ids_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
        ]
      }
      fictions: {
        Row: {
          id: string
          title: string
          type: string
          year: number
          author: string | null
          genre: string
          description: string
          active: boolean
          slug: string
          duration_sec: number | null
          status: "pending" | "approved" | "rejected"
          created_by: string | null
          created_at: string
          updated_at: string
          original_language: string | null
          content_language: string | null
        }
        Insert: {
          id?: string
          title: string
          type: string
          year: number
          author?: string | null
          genre: string
          description: string
          active?: boolean
          slug: string
          duration_sec?: number | null
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
          original_language?: string | null
          content_language?: string | null
        }
        Update: {
          id?: string
          title?: string
          type?: string
          year?: number
          author?: string | null
          genre?: string
          description?: string
          active?: boolean
          slug?: string
          duration_sec?: number | null
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
          original_language?: string | null
          content_language?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fictions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          id: string
          name: string
          country: string
          slug: string
          lat: number
          lng: number
          zoom: number
          image_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          country: string
          slug: string
          lat: number
          lng: number
          zoom: number
          image_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          country?: string
          slug?: string
          lat?: number
          lng?: number
          zoom?: number
          image_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      asset_images: {
        Row: {
          id: string
          entity_type: string
          entity_id: string
          role: string
          variant: string
          url: string
          focus_x: number
          focus_y: number
          created_at: string
        }
        Insert: {
          id?: string
          entity_type: string
          entity_id: string
          role: string
          variant: string
          url: string
          focus_x?: number
          focus_y?: number
          created_at?: string
        }
        Update: {
          id?: string
          entity_type?: string
          entity_id?: string
          role?: string
          variant?: string
          url?: string
          focus_x?: number
          focus_y?: number
          created_at?: string
        }
        Relationships: []
      }
      locations: {
        Row: {
          id: string
          formatted_address: string
          post_code: string | null
          latitude: number
          longitude: number
          name: string
          type: string | null
          external_id: string | null
          provider: string | null
          city_id: string
          is_landmark: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          formatted_address: string
          post_code?: string | null
          latitude: number
          longitude: number
          name: string
          type?: string | null
          external_id?: string | null
          provider?: string | null
          city_id: string
          is_landmark?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          formatted_address?: string
          post_code?: string | null
          latitude?: number
          longitude?: number
          name?: string
          type?: string | null
          external_id?: string | null
          provider?: string | null
          city_id?: string
          is_landmark?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      location_view_references: {
        Row: {
          id: string
          location_id: string
          provider: string
          camera_latitude: number
          camera_longitude: number
          heading: number
          pitch: number
          fov: number
          external_pano_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          location_id: string
          provider?: string
          camera_latitude: number
          camera_longitude: number
          heading: number
          pitch: number
          fov: number
          external_pano_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          location_id?: string
          provider?: string
          camera_latitude?: number
          camera_longitude?: number
          heading?: number
          pitch?: number
          fov?: number
          external_pano_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_view_references_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: true
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          id: string
          fiction_id: string
          location_id: string | null
          description: string | null
          active: boolean
          name: string
          slug: string
          status: "pending" | "approved" | "rejected"
          created_by: string | null
          created_at: string
          updated_at: string
          shoot_environment: "interior" | "exterior" | "interior_exterior" | null
          relation_kind: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to"
        }
        Insert: {
          id?: string
          fiction_id: string
          location_id?: string | null
          description?: string | null
          active?: boolean
          name: string
          slug: string
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
          shoot_environment?: "interior" | "exterior" | "interior_exterior" | null
          relation_kind?: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to"
        }
        Update: {
          id?: string
          fiction_id?: string
          location_id?: string | null
          description?: string | null
          active?: boolean
          name?: string
          slug?: string
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
          shoot_environment?: "interior" | "exterior" | "interior_exterior" | null
          relation_kind?: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to"
        }
        Relationships: [
          {
            foreignKeyName: "places_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "places_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "places_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      place_relationships: {
        Row: {
          id: string
          type: Database["public"]["Enums"]["place_relationship_type"]
          name: string
          slug: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          type: Database["public"]["Enums"]["place_relationship_type"]
          name: string
          slug: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          type?: Database["public"]["Enums"]["place_relationship_type"]
          name?: string
          slug?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      place_relationship_members: {
        Row: {
          id: string
          place_relationship_id: string
          type: Database["public"]["Enums"]["place_relationship_type"]
          place_id: string
          created_at: string
        }
        Insert: {
          id?: string
          place_relationship_id: string
          type: Database["public"]["Enums"]["place_relationship_type"]
          place_id: string
          created_at?: string
        }
        Update: {
          id?: string
          place_relationship_id?: string
          type?: Database["public"]["Enums"]["place_relationship_type"]
          place_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "place_relationship_members_group_fkey"
            columns: ["place_relationship_id", "type"]
            isOneToOne: false
            referencedRelation: "place_relationships"
            referencedColumns: ["id", "type"]
          },
          {
            foreignKeyName: "place_relationship_members_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      scenes: {
        Row: {
          id: string
          fiction_id: string
          /** @deprecated Superseded by `scene_places` (063). Dropped in 064. */
          place_id: string | null
          title: string
          description: string
          quote: string | null
          timestamp_label: string | null
          season: number | null
          episode: number | null
          episode_title: string | null
          video_url: string | null
          preview_url: string | null
          sort_order: number
          active: boolean
          status: "pending" | "approved" | "rejected"
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          fiction_id: string
          /** @deprecated Superseded by `scene_places` (063). Dropped in 064. */
          place_id?: string | null
          title: string
          description: string
          quote?: string | null
          timestamp_label?: string | null
          season?: number | null
          episode?: number | null
          episode_title?: string | null
          video_url?: string | null
          preview_url?: string | null
          sort_order?: number
          active?: boolean
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          fiction_id?: string
          /** @deprecated Superseded by `scene_places` (063). Dropped in 064. */
          place_id?: string | null
          title?: string
          description?: string
          quote?: string | null
          timestamp_label?: string | null
          season?: number | null
          episode?: number | null
          episode_title?: string | null
          video_url?: string | null
          preview_url?: string | null
          sort_order?: number
          active?: boolean
          status?: "pending" | "approved" | "rejected"
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scenes_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scenes_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      scene_places: {
        Row: {
          id: string
          scene_id: string
          place_id: string
          sort_order: number
          start_second: number | null
          end_second: number | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          scene_id: string
          place_id: string
          sort_order?: number
          start_second?: number | null
          end_second?: number | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          scene_id?: string
          place_id?: string
          sort_order?: number
          start_second?: number | null
          end_second?: number | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scene_places_scene_id_fkey"
            columns: ["scene_id"]
            isOneToOne: false
            referencedRelation: "scenes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scene_places_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      interests: {
        Row: {
          id: string
          key: string
          category: string | null
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          key: string
          category?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          key?: string
          category?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      interest_translations: {
        Row: {
          interest_id: string
          locale: string
          label: string
          description: string | null
        }
        Insert: {
          interest_id: string
          locale: string
          label: string
          description?: string | null
        }
        Update: {
          interest_id?: string
          locale?: string
          label?: string
          description?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interest_translations_interest_id_fkey"
            columns: ["interest_id"]
            isOneToOne: false
            referencedRelation: "interests"
            referencedColumns: ["id"]
          },
        ]
      }
      persons: {
        Row: {
          id: string
          name: string
          bio: string | null
          photo_url: string | null
          birth_year: number | null
          nationality: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          bio?: string | null
          photo_url?: string | null
          birth_year?: number | null
          nationality?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          bio?: string | null
          photo_url?: string | null
          birth_year?: number | null
          nationality?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      fiction_persons: {
        Row: {
          id: string
          fiction_id: string
          person_id: string
          role: string
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          fiction_id: string
          person_id: string
          role: string
          sort_order?: number
          created_at?: string
        }
        Update: {
          id?: string
          fiction_id?: string
          person_id?: string
          role?: string
          sort_order?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiction_persons_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiction_persons_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "persons"
            referencedColumns: ["id"]
          },
        ]
      }
      fiction_interests: {
        Row: {
          fiction_id: string
          interest_id: string
          weight: number
          created_at: string
        }
        Insert: {
          fiction_id: string
          interest_id: string
          weight?: number
          created_at?: string
        }
        Update: {
          fiction_id?: string
          interest_id?: string
          weight?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiction_interests_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiction_interests_interest_id_fkey"
            columns: ["interest_id"]
            isOneToOne: false
            referencedRelation: "interests"
            referencedColumns: ["id"]
          },
        ]
      }
      user_interests: {
        Row: {
          user_id: string
          interest_id: string
          source: string
          created_at: string
        }
        Insert: {
          user_id: string
          interest_id: string
          source?: string
          created_at?: string
        }
        Update: {
          user_id?: string
          interest_id?: string
          source?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_interests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_interests_interest_id_fkey"
            columns: ["interest_id"]
            isOneToOne: false
            referencedRelation: "interests"
            referencedColumns: ["id"]
          },
        ]
      }
      fiction_likes: {
        Row: {
          user_id: string
          fiction_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          fiction_id: string
          created_at?: string
        }
        Update: {
          user_id?: string
          fiction_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiction_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiction_likes_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
        ]
      }
      place_wishlists: {
        Row: {
          user_id: string
          place_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          place_id: string
          created_at?: string
        }
        Update: {
          user_id?: string
          place_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "place_wishlists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "place_wishlists_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      user_homes: {
        Row: {
          id: string
          user_id: string
          city_id: string
          date_from: string
          date_to: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          city_id: string
          date_from: string
          date_to?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          city_id?: string
          date_from?: string
          date_to?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_homes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_homes_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      city_checkins: {
        Row: {
          id: string
          user_id: string
          city_id: string
          lat: number | null
          lng: number | null
          origin: string
          checked_at: string
        }
        Insert: {
          id?: string
          user_id: string
          city_id: string
          lat?: number | null
          lng?: number | null
          origin: string
          checked_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          city_id?: string
          lat?: number | null
          lng?: number | null
          origin?: string
          checked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "city_checkins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_checkins_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      contributions: {
        Row: {
          id: string
          user_id: string
          type:
            | "create_fiction"
            | "create_place"
            | "add_scene"
            | "add_photo"
            | "add_place_to_scene"
            | "add_credits"
            | "link_place_relationship"
            | "enrich_entity"
            | "correct_data"
            | "mark_inaccessible"
            | "add_tip"
            | "checkin"
          entity_type: "fiction" | "place" | "scene"
          entity_id: string
          status: "pending" | "approved" | "rejected"
          moderator_id: string | null
          moderator_note: string | null
          fpp_awarded: number | null
          origin: string
          external_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type:
            | "create_fiction"
            | "create_place"
            | "add_scene"
            | "add_photo"
            | "add_place_to_scene"
            | "add_credits"
            | "link_place_relationship"
            | "enrich_entity"
            | "correct_data"
            | "mark_inaccessible"
            | "add_tip"
            | "checkin"
          entity_type: "fiction" | "place" | "scene"
          entity_id: string
          status?: "pending" | "approved" | "rejected"
          moderator_id?: string | null
          moderator_note?: string | null
          fpp_awarded?: number | null
          origin?: string
          external_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          type?:
            | "create_fiction"
            | "create_place"
            | "add_scene"
            | "add_photo"
            | "add_place_to_scene"
            | "add_credits"
            | "link_place_relationship"
            | "enrich_entity"
            | "correct_data"
            | "mark_inaccessible"
            | "add_tip"
            | "checkin"
          entity_type?: "fiction" | "place" | "scene"
          entity_id?: string
          status?: "pending" | "approved" | "rejected"
          moderator_id?: string | null
          moderator_note?: string | null
          fpp_awarded?: number | null
          origin?: string
          external_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contributions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contributions_moderator_id_fkey"
            columns: ["moderator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_pending_images: {
        Row: {
          id: string
          contribution_id: string
          role: "avatar" | "hero" | "cover" | "banner"
          variant: "xs" | "sm" | "lg" | "xl"
          storage_path: string
          focus_x: number
          focus_y: number
          created_at: string
        }
        Insert: {
          id?: string
          contribution_id: string
          role: "avatar" | "hero" | "cover" | "banner"
          variant: "xs" | "sm" | "lg" | "xl"
          storage_path: string
          focus_x?: number
          focus_y?: number
          created_at?: string
        }
        Update: {
          id?: string
          contribution_id?: string
          role?: "avatar" | "hero" | "cover" | "banner"
          variant?: "xs" | "sm" | "lg" | "xl"
          storage_path?: string
          focus_x?: number
          focus_y?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_pending_images_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: false
            referencedRelation: "contributions"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_pending_scene_places: {
        Row: {
          id: string
          contribution_id: string
          place_id: string
          start_second: number | null
          end_second: number | null
          created_at: string
        }
        Insert: {
          id?: string
          contribution_id: string
          place_id: string
          start_second?: number | null
          end_second?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          contribution_id?: string
          place_id?: string
          start_second?: number | null
          end_second?: number | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_pending_scene_places_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: false
            referencedRelation: "contributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_scene_places_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_pending_fiction_persons: {
        Row: {
          id: string
          contribution_id: string
          person_id: string
          role: string
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          contribution_id: string
          person_id: string
          role: string
          sort_order?: number
          created_at?: string
        }
        Update: {
          id?: string
          contribution_id?: string
          person_id?: string
          role?: string
          sort_order?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_pending_fiction_persons_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: true
            referencedRelation: "contributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_fiction_persons_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "persons"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_pending_place_relationships: {
        Row: {
          id: string
          contribution_id: string
          kind: "shared_clone" | "composite"
          source_place_id: string | null
          target_fiction_id: string | null
          place_name: string | null
          description: string | null
          relation_kind: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to" | null
          shoot_environment: "interior" | "exterior" | "interior_exterior" | null
          relationship_name: string | null
          place_a_id: string | null
          place_b_id: string | null
          group_name: string | null
          created_at: string
        }
        Insert: {
          id?: string
          contribution_id: string
          kind: "shared_clone" | "composite"
          source_place_id?: string | null
          target_fiction_id?: string | null
          place_name?: string | null
          description?: string | null
          relation_kind?: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to" | null
          shoot_environment?: "interior" | "exterior" | "interior_exterior" | null
          relationship_name?: string | null
          place_a_id?: string | null
          place_b_id?: string | null
          group_name?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          contribution_id?: string
          kind?: "shared_clone" | "composite"
          source_place_id?: string | null
          target_fiction_id?: string | null
          place_name?: string | null
          description?: string | null
          relation_kind?: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to" | null
          shoot_environment?: "interior" | "exterior" | "interior_exterior" | null
          relationship_name?: string | null
          place_a_id?: string | null
          place_b_id?: string | null
          group_name?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_pending_place_relationships_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: true
            referencedRelation: "contributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_place_relationships_source_place_id_fkey"
            columns: ["source_place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_place_relationships_target_fiction_id_fkey"
            columns: ["target_fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_place_relationships_place_a_id_fkey"
            columns: ["place_a_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_pending_place_relationships_place_b_id_fkey"
            columns: ["place_b_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      place_checkins: {
        Row: {
          id: string
          user_id: string
          place_id: string
          lat: number | null
          lng: number | null
          distance_m: number | null
          verified: boolean | null
          origin: string
          checked_at: string
        }
        Insert: {
          id?: string
          user_id: string
          place_id: string
          lat?: number | null
          lng?: number | null
          distance_m?: number | null
          verified?: boolean | null
          origin: string
          checked_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          place_id?: string
          lat?: number | null
          lng?: number | null
          distance_m?: number | null
          verified?: boolean | null
          origin?: string
          checked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "place_checkins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "place_checkins_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      hunt_sources: {
        Row: {
          id: string
          fiction_id: string | null
          context_label: string | null
          context_label_normalized: string | null
          source_url: string
          source_url_normalized: string
          scraped_markdown: string | null
          scrape_provider: string | null
          scrape_status: string
          research_note: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          fiction_id?: string | null
          context_label?: string | null
          context_label_normalized?: string | null
          source_url: string
          source_url_normalized: string
          scraped_markdown?: string | null
          scrape_provider?: string | null
          scrape_status?: string
          research_note?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          fiction_id?: string | null
          context_label?: string | null
          context_label_normalized?: string | null
          source_url?: string
          source_url_normalized?: string
          scraped_markdown?: string | null
          scrape_provider?: string | null
          scrape_status?: string
          research_note?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunt_sources_fiction_id_fkey"
            columns: ["fiction_id"]
            isOneToOne: false
            referencedRelation: "fictions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunt_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hunts: {
        Row: {
          id: string
          hunt_source_id: string
          payload: { places: unknown[] }
          status: string
          outcome: string | null
          hunter_note: string | null
          stats: Record<string, number>
          created_by: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          hunt_source_id: string
          payload?: { places: unknown[] }
          status?: string
          outcome?: string | null
          hunter_note?: string | null
          stats?: Record<string, number>
          created_by?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          hunt_source_id?: string
          payload?: { places: unknown[] }
          status?: string
          outcome?: string | null
          hunter_note?: string | null
          stats?: Record<string, number>
          created_by?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hunts_hunt_source_id_fkey"
            columns: ["hunt_source_id"]
            isOneToOne: false
            referencedRelation: "hunt_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hunts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_suppressions: {
        Row: {
          id: string
          user_id: string
          email_type: string
          reason: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          email_type: string
          reason?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          email_type?: string
          reason?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_suppressions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_batches: {
        Row: {
          id: string
          email_type: string
          subject: string
          custom_message: string
          template_props: Json
          created_by: string
          source: string
          status: string
          dry_run: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          email_type: string
          subject: string
          custom_message: string
          template_props?: Json
          created_by: string
          source: string
          status?: string
          dry_run?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email_type?: string
          subject?: string
          custom_message?: string
          template_props?: Json
          created_by?: string
          source?: string
          status?: string
          dry_run?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sends: {
        Row: {
          id: string
          batch_id: string
          user_id: string
          email_type: string
          email_to: string
          name_to: string
          status: string
          error: string | null
          attempts: number
          resend_message_id: string | null
          sent_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          batch_id: string
          user_id: string
          email_type: string
          email_to: string
          name_to: string
          status?: string
          error?: string | null
          attempts?: number
          resend_message_id?: string | null
          sent_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          batch_id?: string
          user_id?: string
          email_type?: string
          email_to?: string
          name_to?: string
          status?: string
          error?: string | null
          attempts?: number
          resend_message_id?: string | null
          sent_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sends_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "email_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_sends_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      import_tmdb_movie: {
        Args: {
          p_tmdb_id: string
          p_imdb_id: string | null
          p_data: Json
        }
        Returns: Json
      }
      import_fiction_place: {
        Args: {
          p_fiction_id: string
          p_data: Json
        }
        Returns: Json
      }
      check_username_available: {
        Args: { p_username: string }
        Returns: boolean
      }
      is_admin_profile: {
        Args: Record<string, never>
        Returns: boolean
      }
      admin_search_email_recipients: {
        Args: { q: string; filter?: string }
        Returns: {
          id: string
          email: string
          username: string | null
          full_name: string | null
          created_at: string
        }[]
      }
      admin_resolve_email_recipients: {
        Args: { ids: string[] }
        Returns: {
          id: string
          email: string
          username: string | null
          full_name: string | null
        }[]
      }
      queue_email_batch: {
        Args: {
          p_email_type: string
          p_subject: string
          p_custom_message: string
          p_template_props: Json
          p_created_by: string
          p_source: string
          p_dry_run: boolean
          p_recipients: Json
        }
        Returns: string
      }
      map_place_clusters: {
        Args: {
          p_west: number
          p_south: number
          p_east: number
          p_north: number
          p_grid_deg: number
          p_fiction_ids?: string[] | null
          p_max_clusters?: number
        }
        Returns: {
          cluster_id: string
          lat: number
          lng: number
          place_count: number
          dominant_city_id: string | null
          dominant_share: number
          city_count: number
          fiction_total: number
          top_fiction_ids: string[]
        }[]
      }
    }
    Enums: {
      contribution_status: "pending" | "approved" | "rejected"
      place_shoot_environment: "interior" | "exterior" | "interior_exterior"
      place_relation_kind: "filmed" | "featured" | "mentioned" | "inspired_by" | "related_to"
      place_relationship_type: "shared" | "composite"
      contribution_type:
        | "create_fiction"
        | "create_place"
        | "add_scene"
        | "add_photo"
        | "add_place_to_scene"
        | "add_credits"
        | "link_place_relationship"
        | "enrich_entity"
        | "correct_data"
        | "mark_inaccessible"
        | "add_tip"
        | "checkin"
      contribution_entity_type: "fiction" | "place" | "scene"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// ---------------------------------------------------------------------------
// Helper types — shorthand for accessing table Row / Insert / Update shapes.
// These survive regeneration because `supabase gen types` emits them too.
// ---------------------------------------------------------------------------

type PublicSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  PublicTableNameOrOptions extends
    | keyof (PublicSchema["Tables"] & PublicSchema["Views"])
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof (Database[PublicTableNameOrOptions["schema"]]["Tables"] &
        Database[PublicTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? (Database[PublicTableNameOrOptions["schema"]]["Tables"] &
      Database[PublicTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : PublicTableNameOrOptions extends keyof (PublicSchema["Tables"] &
        PublicSchema["Views"])
    ? (PublicSchema["Tables"] &
        PublicSchema["Views"])[PublicTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  PublicTableNameOrOptions extends
    | keyof PublicSchema["Tables"]
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : PublicTableNameOrOptions extends keyof PublicSchema["Tables"]
    ? PublicSchema["Tables"][PublicTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  PublicTableNameOrOptions extends
    | keyof PublicSchema["Tables"]
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : PublicTableNameOrOptions extends keyof PublicSchema["Tables"]
    ? PublicSchema["Tables"][PublicTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

// ---------------------------------------------------------------------------
// Table shorthand exports — use these in modules instead of per-module supabase.model files.
// ---------------------------------------------------------------------------

export type ProfileRow = Tables<"profiles">
export type ProfileInsert = TablesInsert<"profiles">
export type ProfileUpdate = TablesUpdate<"profiles">

export type FictionRow = Tables<"fictions">
export type FictionInsert = TablesInsert<"fictions">
export type FictionUpdate = TablesUpdate<"fictions">

export type CityRow = Tables<"cities">
export type CityInsert = TablesInsert<"cities">
export type CityUpdate = TablesUpdate<"cities">

export type AssetImageRow = Tables<"asset_images">
export type AssetImageInsert = TablesInsert<"asset_images">
export type AssetImageUpdate = TablesUpdate<"asset_images">

export type LocationRow = Tables<"locations">
export type LocationInsert = TablesInsert<"locations">
export type LocationUpdate = TablesUpdate<"locations">

export type PlaceRow = Tables<"places">
export type PlaceInsert = TablesInsert<"places">
export type PlaceUpdate = TablesUpdate<"places">

export type SceneRow = Tables<"scenes">
export type SceneInsert = TablesInsert<"scenes">
export type SceneUpdate = TablesUpdate<"scenes">

export type InterestRow = Tables<"interests">
export type InterestInsert = TablesInsert<"interests">
export type InterestUpdate = TablesUpdate<"interests">

export type InterestTranslationRow = Tables<"interest_translations">
export type InterestTranslationInsert = TablesInsert<"interest_translations">
export type InterestTranslationUpdate = TablesUpdate<"interest_translations">

export type FictionInterestRow = Tables<"fiction_interests">
export type FictionInterestInsert = TablesInsert<"fiction_interests">
export type FictionInterestUpdate = TablesUpdate<"fiction_interests">

export type UserInterestRow = Tables<"user_interests">
export type UserInterestInsert = TablesInsert<"user_interests">
export type UserInterestUpdate = TablesUpdate<"user_interests">

export type FictionLikeRow = Tables<"fiction_likes">
export type FictionLikeInsert = TablesInsert<"fiction_likes">
export type FictionLikeUpdate = TablesUpdate<"fiction_likes">

export type PlaceWishlistRow = Tables<"place_wishlists">
export type PlaceWishlistInsert = TablesInsert<"place_wishlists">
export type PlaceWishlistUpdate = TablesUpdate<"place_wishlists">

export type PersonRow = Tables<"persons">
export type PersonInsert = TablesInsert<"persons">
export type PersonUpdate = TablesUpdate<"persons">

export type FictionPersonRow = Tables<"fiction_persons">
export type FictionPersonInsert = TablesInsert<"fiction_persons">
export type FictionPersonUpdate = TablesUpdate<"fiction_persons">

export type UserHomeRow = Tables<"user_homes">
export type UserHomeInsert = TablesInsert<"user_homes">
export type UserHomeUpdate = TablesUpdate<"user_homes">

export type CityCheckinRow = Tables<"city_checkins">
export type CityCheckinInsert = TablesInsert<"city_checkins">
export type CityCheckinUpdate = TablesUpdate<"city_checkins">

export type PlaceCheckinRow = Tables<"place_checkins">
export type PlaceCheckinInsert = TablesInsert<"place_checkins">
export type PlaceCheckinUpdate = TablesUpdate<"place_checkins">

export type ContributionRow = Tables<"contributions">
export type ContributionPendingImageRow = Tables<"contribution_pending_images">
export type ContributionPendingImageInsert = TablesInsert<"contribution_pending_images">
export type ContributionPendingImageUpdate = TablesUpdate<"contribution_pending_images">
export type ContributionPendingScenePlaceRow = Tables<"contribution_pending_scene_places">
export type ContributionPendingScenePlaceInsert = TablesInsert<"contribution_pending_scene_places">
export type ContributionPendingScenePlaceUpdate = TablesUpdate<"contribution_pending_scene_places">
export type ContributionPendingFictionPersonRow = Tables<"contribution_pending_fiction_persons">
export type ContributionPendingFictionPersonInsert = TablesInsert<"contribution_pending_fiction_persons">
export type ContributionPendingFictionPersonUpdate = TablesUpdate<"contribution_pending_fiction_persons">
export type ContributionPendingPlaceRelationshipRow =
  Tables<"contribution_pending_place_relationships">
export type ContributionPendingPlaceRelationshipInsert =
  TablesInsert<"contribution_pending_place_relationships">
export type ContributionInsert = TablesInsert<"contributions">
export type ContributionUpdate = TablesUpdate<"contributions">

export type Enums<
  PublicEnumNameOrOptions extends
    | keyof PublicSchema["Enums"]
    | { schema: keyof Database },
  EnumName extends PublicEnumNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = PublicEnumNameOrOptions extends { schema: keyof Database }
  ? Database[PublicEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : PublicEnumNameOrOptions extends keyof PublicSchema["Enums"]
    ? PublicSchema["Enums"][PublicEnumNameOrOptions]
    : never
