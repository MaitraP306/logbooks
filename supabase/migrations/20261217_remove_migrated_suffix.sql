-- Remove the temporary "(Migrated)" suffix from schema/template display names.
-- This only updates app_settings JSON metadata; it does not touch submissions or logs.
DO $$
DECLARE
  v_schemas jsonb;
  v_templates jsonb;
BEGIN
  SELECT COALESCE(value, '[]'::jsonb) INTO v_schemas
  FROM public.app_settings WHERE key = 'schema_templates';
  IF jsonb_typeof(v_schemas) = 'array' THEN
    SELECT COALESCE(jsonb_agg(
      CASE WHEN COALESCE(item->>'name','') LIKE '% (Migrated)'
        THEN jsonb_set(item, '{name}', to_jsonb(regexp_replace(item->>'name', ' \\(Migrated\\)$', '')))
        ELSE item END
    ), '[]'::jsonb) INTO v_schemas
    FROM jsonb_array_elements(v_schemas) AS item;
    UPDATE public.app_settings SET value = v_schemas, updated_at = now()
    WHERE key = 'schema_templates';
  END IF;

  SELECT COALESCE(value, '[]'::jsonb) INTO v_templates
  FROM public.app_settings WHERE key = 'store_log_templates';
  IF jsonb_typeof(v_templates) = 'array' THEN
    SELECT COALESCE(jsonb_agg(
      CASE WHEN COALESCE(item->>'name','') LIKE '% (Migrated)'
        THEN jsonb_set(item, '{name}', to_jsonb(regexp_replace(item->>'name', ' \\(Migrated\\)$', '')))
        ELSE item END
    ), '[]'::jsonb) INTO v_templates
    FROM jsonb_array_elements(v_templates) AS item;
    UPDATE public.app_settings SET value = v_templates, updated_at = now()
    WHERE key = 'store_log_templates';
  END IF;
END $$;
