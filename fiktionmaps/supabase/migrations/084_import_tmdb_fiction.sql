-- Generalize TMDB import for movies and TV series.
-- TV series use provider tmdb_tv so numeric IDs never collide with movies.

CREATE OR REPLACE FUNCTION public.import_tmdb_movie(
  p_tmdb_id text,
  p_imdb_id text,
  p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tmdb_fiction_id uuid;
  v_imdb_fiction_id uuid;
  v_fiction public.fictions%ROWTYPE;
  v_base text := p_data->>'slug';
  v_slug text;
  v_counter integer := 2;
  v_created boolean := false;
  v_type text := p_data->>'type';
  v_provider text;
BEGIN
  IF NOT public.is_admin_profile() THEN
    RAISE EXCEPTION 'Administrator access is required to import';
  END IF;
  IF p_tmdb_id IS NULL OR p_tmdb_id !~ '^[1-9][0-9]*$'
    OR (p_imdb_id IS NOT NULL AND p_imdb_id !~ '^tt[0-9]{7,}$') THEN
    RAISE EXCEPTION 'Invalid external fiction ID';
  END IF;
  IF v_type IS DISTINCT FROM 'movie' AND v_type IS DISTINCT FROM 'tv-series' THEN
    RAISE EXCEPTION 'Invalid fiction data';
  END IF;
  IF p_data IS NULL OR v_base IS NULL OR v_base !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR COALESCE(btrim(p_data->>'title'), '') = ''
    OR COALESCE(btrim(p_data->>'description'), '') = ''
    OR COALESCE(btrim(p_data->>'genre'), '') = ''
    OR p_data->>'year' IS NULL
    OR (p_data->>'year')::integer NOT BETWEEN 1900 AND extract(year FROM current_date)::integer THEN
    RAISE EXCEPTION 'Invalid fiction data';
  END IF;

  v_provider := CASE WHEN v_type = 'tv-series' THEN 'tmdb_tv' ELSE 'tmdb' END;

  -- Consistent lock order serializes imports of the same external identity.
  PERFORM pg_advisory_xact_lock(hashtextextended('fiction:' || v_provider || ':' || p_tmdb_id, 0));
  IF p_imdb_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('fiction:imdb:' || p_imdb_id, 0));
  END IF;

  SELECT fiction_id INTO v_tmdb_fiction_id FROM public.fiction_external_ids
    WHERE provider = v_provider AND external_id = p_tmdb_id;
  SELECT fiction_id INTO v_imdb_fiction_id FROM public.fiction_external_ids
    WHERE provider = 'imdb' AND external_id = p_imdb_id;

  IF v_tmdb_fiction_id IS NOT NULL AND v_imdb_fiction_id IS NOT NULL
    AND v_tmdb_fiction_id <> v_imdb_fiction_id THEN
    RAISE EXCEPTION 'TMDB and IMDb IDs belong to different fictions';
  END IF;

  IF COALESCE(v_tmdb_fiction_id, v_imdb_fiction_id) IS NOT NULL THEN
    SELECT * INTO STRICT v_fiction FROM public.fictions
      WHERE id = COALESCE(v_tmdb_fiction_id, v_imdb_fiction_id) FOR UPDATE;
    IF v_fiction.type <> v_type THEN
      RAISE EXCEPTION 'External ID is linked to a different fiction type';
    END IF;
    IF v_tmdb_fiction_id IS NULL THEN
      -- UNIQUE(fiction_id, provider) rejects a conflicting TMDB identity.
      INSERT INTO public.fiction_external_ids (fiction_id, provider, external_id)
        VALUES (v_fiction.id, v_provider, p_tmdb_id);
    END IF;
    -- Preserve existing metadata, moderation status and active flag.
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended('fiction:slug:' || v_base, 0));
    v_slug := v_base;
    IF EXISTS (SELECT 1 FROM public.fictions WHERE slug = v_slug) THEN
      v_slug := v_base || '-' || (p_data->>'year');
      WHILE EXISTS (SELECT 1 FROM public.fictions WHERE slug = v_slug) LOOP
        v_slug := v_base || '-' || (p_data->>'year') || '-' || v_counter;
        v_counter := v_counter + 1;
      END LOOP;
    END IF;

    INSERT INTO public.fictions (
      title, type, year, genre, description, active, duration_sec, slug,
      author, status, created_by, original_language, content_language
    ) VALUES (
      p_data->>'title', v_type, (p_data->>'year')::integer,
      p_data->>'genre', p_data->>'description', true,
      (p_data->>'duration_sec')::integer, v_slug, NULL, 'pending', (SELECT auth.uid()),
      p_data->>'original_language', p_data->>'content_language'
    ) RETURNING * INTO v_fiction;

    INSERT INTO public.fiction_external_ids (fiction_id, provider, external_id)
      VALUES (v_fiction.id, v_provider, p_tmdb_id);
    IF p_imdb_id IS NOT NULL THEN
      INSERT INTO public.fiction_external_ids (fiction_id, provider, external_id)
        VALUES (v_fiction.id, 'imdb', p_imdb_id);
    END IF;

    -- Publish in this transaction once the caller is an admin session.
    UPDATE public.fictions SET status = 'approved', active = true
      WHERE id = v_fiction.id RETURNING * INTO v_fiction;
    v_created := true;
  END IF;

  RETURN jsonb_build_object('created', v_created, 'fiction', jsonb_build_object(
    'id', v_fiction.id, 'slug', v_fiction.slug, 'title', v_fiction.title,
    'year', v_fiction.year, 'active', v_fiction.active, 'status', v_fiction.status
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.import_tmdb_movie(text, text, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.import_tmdb_movie(text, text, jsonb) TO authenticated;
