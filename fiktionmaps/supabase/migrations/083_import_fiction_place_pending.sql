-- Draft place import: one transaction creates the city (when missing), the location,
-- the Street View pose, a pending inactive place, and the mcp contribution.
-- A pending or approved place of the same fiction within 100m is returned unchanged.
-- A rejected place does not occupy the point.

ALTER TABLE public.contributions DROP CONSTRAINT IF EXISTS contributions_origin_check;
ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_origin_check
  CHECK (origin IN ('manual', 'hunt', 'mcp'));

CREATE OR REPLACE FUNCTION public.import_fiction_place(
  p_fiction_id uuid,
  p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_fiction public.fictions%ROWTYPE;
  v_lat double precision;
  v_lng double precision;
  v_base text := p_data->>'slug';
  v_slug text;
  v_counter integer := 2;
  v_relation text := COALESCE(NULLIF(p_data->>'relation_kind', ''), 'filmed');
  v_shoot text := NULLIF(p_data->>'shoot_environment', '');
  v_city_id uuid;
  v_city_slug text;
  v_city_counter integer := 2;
  v_existing_id uuid;
  v_existing_slug text;
  v_existing_name text;
  v_existing_active boolean;
  v_existing_status public.contribution_status;
  v_location_id uuid;
  v_place public.places%ROWTYPE;
  v_contribution_id uuid;
  v_view jsonb := p_data->'street_view';
  v_heading double precision;
  v_pitch double precision;
  v_fov double precision;
BEGIN
  IF NOT public.is_admin_profile() THEN
    RAISE EXCEPTION 'Administrator access is required to import';
  END IF;
  IF p_fiction_id IS NULL OR p_data IS NULL OR v_base IS NULL
    OR v_base !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR COALESCE(btrim(p_data->>'name'), '') = ''
    OR char_length(btrim(p_data->>'name')) > 80
    OR COALESCE(btrim(p_data->>'description'), '') = ''
    OR COALESCE(btrim(p_data->>'location_name'), '') = ''
    OR COALESCE(btrim(p_data->>'formatted_address'), '') = ''
    OR p_data->>'provider' NOT IN ('mapbox', 'google')
    OR v_relation NOT IN ('filmed', 'featured', 'mentioned', 'inspired_by', 'related_to')
    OR (v_shoot IS NOT NULL AND v_shoot NOT IN ('interior', 'exterior', 'interior_exterior'))
    OR (
      NULLIF(p_data->>'city_id', '') IS NOT NULL
      AND (p_data->>'city_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) THEN
    RAISE EXCEPTION 'Invalid place data';
  END IF;

  BEGIN
    v_lat := (p_data->>'latitude')::double precision;
    v_lng := (p_data->>'longitude')::double precision;
  EXCEPTION
    WHEN invalid_text_representation OR numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Invalid place data';
  END;
  IF v_lat IS NULL OR v_lng IS NULL OR v_lat < -90 OR v_lat > 90 OR v_lng < -180 OR v_lng > 180
    OR (v_lat = 0 AND v_lng = 0) THEN
    RAISE EXCEPTION 'Invalid place data';
  END IF;

  SELECT * INTO v_fiction FROM public.fictions WHERE id = p_fiction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fiction not found';
  END IF;
  IF v_fiction.status <> 'approved' OR v_fiction.active IS NOT TRUE THEN
    RAISE EXCEPTION 'Fiction is not published';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('place:fiction:' || p_fiction_id::text, 0));

  SELECT s.id, s.slug, s.name, s.active, s.status
  INTO v_existing_id, v_existing_slug, v_existing_name, v_existing_active, v_existing_status
  FROM (
    SELECT
      p.id,
      p.slug,
      p.name,
      p.active,
      p.status,
      (
        6371000 * 2 * atan2(
          sqrt(LEAST(1::float8, GREATEST(0::float8, a.a))),
          sqrt(GREATEST(0::float8, 1::float8 - LEAST(1::float8, GREATEST(0::float8, a.a))))
        )
      ) AS meters
    FROM public.places p
    JOIN public.locations l ON l.id = p.location_id
    CROSS JOIN LATERAL (
      SELECT
        power(sin(radians(l.latitude - v_lat) / 2), 2)
        + cos(radians(v_lat)) * cos(radians(l.latitude))
          * power(sin(radians(l.longitude - v_lng) / 2), 2) AS a
    ) a
    WHERE p.fiction_id = p_fiction_id
      AND p.status IS DISTINCT FROM 'rejected'
  ) s
  WHERE s.meters < 100
  ORDER BY s.meters
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'created', false,
      'contributionId', NULL,
      'cityId', NULL,
      'place', jsonb_build_object(
        'id', v_existing_id,
        'slug', v_existing_slug,
        'name', v_existing_name,
        'active', v_existing_active,
        'status', v_existing_status
      )
    );
  END IF;

  IF NULLIF(p_data->>'city_id', '') IS NOT NULL THEN
    v_city_id := (p_data->>'city_id')::uuid;
  ELSE
    IF COALESCE(btrim(p_data->>'city_name'), '') = ''
      OR COALESCE(btrim(p_data->>'city_country'), '') = ''
      OR COALESCE(p_data->>'city_slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION 'Invalid place data';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(
      'city:' || lower(btrim(p_data->>'city_name')) || ':' || lower(btrim(p_data->>'city_country')),
      0
    ));
    SELECT id INTO v_city_id
    FROM public.cities
    WHERE lower(name) = lower(btrim(p_data->>'city_name'))
      AND lower(country) = lower(btrim(p_data->>'city_country'))
    LIMIT 1;
    IF v_city_id IS NULL THEN
      v_city_slug := p_data->>'city_slug';
      IF EXISTS (SELECT 1 FROM public.cities WHERE slug = v_city_slug) THEN
        WHILE EXISTS (SELECT 1 FROM public.cities WHERE slug = v_city_slug || '-' || v_city_counter) LOOP
          v_city_counter := v_city_counter + 1;
        END LOOP;
        v_city_slug := v_city_slug || '-' || v_city_counter;
      END IF;
      INSERT INTO public.cities (name, country, slug, lat, lng, zoom)
      VALUES (
        btrim(p_data->>'city_name'),
        btrim(p_data->>'city_country'),
        v_city_slug,
        v_lat,
        v_lng,
        12
      )
      RETURNING id INTO v_city_id;
    END IF;
  END IF;

  v_slug := v_base;
  IF EXISTS (
    SELECT 1 FROM public.places WHERE fiction_id = p_fiction_id AND slug = v_slug
  ) THEN
    v_slug := v_base || '-' || v_counter;
    WHILE EXISTS (
      SELECT 1 FROM public.places WHERE fiction_id = p_fiction_id AND slug = v_slug
    ) LOOP
      v_counter := v_counter + 1;
      v_slug := v_base || '-' || v_counter;
    END LOOP;
  END IF;

  INSERT INTO public.locations (
    city_id, name, formatted_address, post_code, latitude, longitude,
    external_id, provider, is_landmark
  ) VALUES (
    v_city_id,
    btrim(p_data->>'location_name'),
    btrim(p_data->>'formatted_address'),
    NULL,
    v_lat,
    v_lng,
    NULL,
    p_data->>'provider',
    false
  ) RETURNING id INTO v_location_id;

  IF v_view IS NOT NULL AND jsonb_typeof(v_view) = 'object' THEN
    BEGIN
      v_heading := (v_view->>'heading')::double precision;
      v_pitch := (v_view->>'pitch')::double precision;
      v_fov := (v_view->>'fov')::double precision;
    EXCEPTION
      WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        RAISE EXCEPTION 'Invalid place data';
    END;
    IF v_heading IS NULL OR v_heading < 0 OR v_heading >= 360
      OR v_pitch IS NULL OR v_pitch < -90 OR v_pitch > 90
      OR v_fov IS NULL OR v_fov < 10 OR v_fov > 120 THEN
      RAISE EXCEPTION 'Invalid place data';
    END IF;
    INSERT INTO public.location_view_references (
      location_id, provider, camera_latitude, camera_longitude, heading, pitch, fov, external_pano_id
    ) VALUES (
      v_location_id,
      'google_street_view',
      (v_view->>'latitude')::double precision,
      (v_view->>'longitude')::double precision,
      v_heading,
      v_pitch,
      v_fov,
      NULLIF(btrim(v_view->>'panoId'), '')
    );
  END IF;

  INSERT INTO public.places (
    fiction_id, location_id, name, slug, description, active, status,
    created_by, relation_kind, shoot_environment
  ) VALUES (
    p_fiction_id,
    v_location_id,
    btrim(p_data->>'name'),
    v_slug,
    btrim(p_data->>'description'),
    false,
    'pending',
    (SELECT auth.uid()),
    v_relation::public.place_relation_kind,
    v_shoot::public.place_shoot_environment
  ) RETURNING * INTO v_place;

  INSERT INTO public.contributions (user_id, type, entity_type, entity_id, status, origin)
  VALUES ((SELECT auth.uid()), 'create_place', 'place', v_place.id, 'pending', 'mcp')
  RETURNING id INTO v_contribution_id;

  RETURN jsonb_build_object(
    'created', true,
    'contributionId', v_contribution_id,
    'cityId', v_city_id,
    'place', jsonb_build_object(
      'id', v_place.id,
      'slug', v_place.slug,
      'name', v_place.name,
      'active', v_place.active,
      'status', v_place.status
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_fiction_place(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.import_fiction_place(uuid, jsonb) TO authenticated;
