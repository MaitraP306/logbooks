-- Migrate existing checklist definitions, temperature items, and temperature
-- field rules into the dynamic template settings used by the updated admin UI.
-- Safe to re-run: generated IDs are deterministic and existing entries are kept.
-- This copies configuration only. Historical submissions remain in their
-- original tables and are not rewritten or deleted.

DO $$
DECLARE
  v_store record;
  v_task record;
  v_schema_id text;
  v_template_id text;
  v_fields jsonb;
  v_schema jsonb;
  v_template jsonb;
  v_schemas jsonb;
  v_templates jsonb;
  v_temp_fields jsonb;
  v_rule record;
BEGIN
  SELECT COALESCE(value, '[]'::jsonb) INTO v_schemas
  FROM public.app_settings WHERE key = 'schema_templates';
  IF v_schemas IS NULL THEN v_schemas := '[]'::jsonb; END IF;

  SELECT COALESCE(value, '[]'::jsonb) INTO v_templates
  FROM public.app_settings WHERE key = 'store_log_templates';
  IF v_templates IS NULL THEN v_templates := '[]'::jsonb; END IF;

  -- Existing checklist task definitions are global in the legacy model.
  -- Copy each active checklist to every active store, preserving its questions.
  FOR v_store IN SELECT id, name FROM public.stores WHERE COALESCE(active, true) = true LOOP
    FOR v_task IN
      SELECT * FROM public.task_types
      WHERE COALESCE(active, true) = true
        AND task_type <> 'temperature'
      ORDER BY sort_order, name
    LOOP
      v_schema_id := md5('legacy-checklist-schema:' || v_task.id::text)::uuid::text;
      v_template_id := md5('legacy-checklist-template:' || v_store.id::text || ':' || v_task.id::text)::uuid::text;

      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', md5('legacy-checklist-field:' || ci.id::text)::uuid::text,
          'legacy_item_id', ci.id,
          'label', ci.name,
          'description', ci.description,
          'type', 'select',
          'required', COALESCE(ci.required, true),
          'options', CASE WHEN jsonb_typeof(ci.options) = 'array' AND jsonb_array_length(ci.options) > 0
                          THEN ci.options ELSE '["Yes","No","N/A"]'::jsonb END
        ) ORDER BY ci.sort_order, ci.created_at
      ), '[]'::jsonb)
      INTO v_fields
      FROM public.checklist_items ci
      WHERE ci.task_type_id = v_task.id AND COALESCE(ci.active, true) = true;

      v_schema := jsonb_build_object(
        'id', v_schema_id,
        'name', v_task.name,
        'fields', v_fields,
        'legacy_source', jsonb_build_object('kind','checklist','task_type_id',v_task.id)
      );

      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_schemas) x WHERE x->>'id' = v_schema_id) THEN
        v_schemas := v_schemas || jsonb_build_array(v_schema);
      END IF;

      v_template := jsonb_build_object(
        'id', v_template_id,
        'store_id', v_store.id,
        'name', v_task.name,
        'type', 'checklist',
        'prompt', '',
        'schema_id', v_schema_id,
        'fields', v_fields,
        'legacy_source', jsonb_build_object('kind','checklist','task_type_id',v_task.id,'time_period',v_task.time_period)
      );

      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_templates) x WHERE x->>'id' = v_template_id) THEN
        v_templates := v_templates || jsonb_build_array(v_template);
      END IF;
    END LOOP;

    -- Temperature schema: metadata fields plus each configured temperature item.
    SELECT jsonb_build_array(
      jsonb_build_object('id','legacy-submitted-by','label','Completed by','type','text','required',true),
      jsonb_build_object('id','legacy-log-date','label','Log date','type','date','required',true),
      jsonb_build_object('id','legacy-notes','label','Notes','type','text','required',false)
    ) || COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', md5('legacy-temperature-field:' || ti.id::text)::uuid::text,
          'legacy_temperature_item_id', ti.id,
          'label', ti.name,
          'type', CASE WHEN lower(COALESCE(ti.category,'')) IN ('other','notes','text') THEN 'text' ELSE 'number' END,
          'required', COALESCE(ti.required,true),
          'unit', ti.unit,
          'category', ti.category,
          'min_value', COALESCE(r.min_value, ti.min_temp),
          'max_value', COALESCE(r.max_value, ti.max_temp),
          'decimal_places', COALESCE(r.decimal_places,1),
          'enforce_range', COALESCE(r.enforce_range,true)
        ) ORDER BY ti.category, ti.sort_order, ti.name
      )
      FROM public.temperature_items ti
      LEFT JOIN public.temperature_log_field_rules r
        ON r.store_id = ti.store_id AND r.temperature_item_id = ti.id
      WHERE ti.store_id = v_store.id AND COALESCE(ti.active,true) = true
    ), '[]'::jsonb)
    INTO v_temp_fields;

    v_schema_id := md5('legacy-temperature-schema:' || v_store.id::text)::uuid::text;
    v_template_id := md5('legacy-temperature-template:' || v_store.id::text)::uuid::text;
    v_schema := jsonb_build_object(
      'id', v_schema_id,
      'name', v_store.name || ' Temperature Log',
      'fields', v_temp_fields,
      'legacy_source', jsonb_build_object('kind','temperature','store_id',v_store.id)
    );
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_schemas) x WHERE x->>'id' = v_schema_id) THEN
      v_schemas := v_schemas || jsonb_build_array(v_schema);
    END IF;

    v_template := jsonb_build_object(
      'id', v_template_id,
      'store_id', v_store.id,
      'name', 'Temperature Log',
      'type', 'temperature',
      'prompt', '',
      'schema_id', v_schema_id,
      'fields', v_temp_fields,
      'legacy_source', jsonb_build_object('kind','temperature','store_id',v_store.id)
    );
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_templates) x WHERE x->>'id' = v_template_id) THEN
      v_templates := v_templates || jsonb_build_array(v_template);
    END IF;
  END LOOP;

  v_schemas := (SELECT COALESCE(jsonb_agg(CASE WHEN x->>'name' LIKE '% (Migrated)' THEN jsonb_set(x, '{name}', to_jsonb(regexp_replace(x->>'name', ' [(]Migrated[)]$', ''))) ELSE x END), '[]'::jsonb) FROM jsonb_array_elements(v_schemas) x);
  v_templates := (SELECT COALESCE(jsonb_agg(CASE WHEN x->>'name' LIKE '% (Migrated)' THEN jsonb_set(x, '{name}', to_jsonb(regexp_replace(x->>'name', ' [(]Migrated[)]$', ''))) ELSE x END), '[]'::jsonb) FROM jsonb_array_elements(v_templates) x);

  INSERT INTO public.app_settings(key,value,updated_at)
  VALUES ('schema_templates', v_schemas, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  INSERT INTO public.app_settings(key,value,updated_at)
  VALUES ('store_log_templates', v_templates, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
END $$;
