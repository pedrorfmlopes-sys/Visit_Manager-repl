-- A local save and its pending review marker commit together. Imported records have no VM creator.
CREATE OR REPLACE FUNCTION vm_stage_directory_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  record_kind text := TG_ARGV[0];
BEGIN
  INSERT INTO invoice_jobs(id,empresa_id,kind,source_id,state,payload)
  SELECT 'directory-review:' || record_kind || ':' || NEW.id, NEW.empresa_id, 'directory-review', NEW.id, 'local',
    jsonb_build_object('recordKind',record_kind,'localId',NEW.id,'owner',NEW.created_by_user_id,'baseUrl',c.base_url)
  FROM invoice_connections c
  WHERE c.empresa_id=NEW.empresa_id AND c.enabled
  ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER vm_stage_entity_review AFTER INSERT ON entidades
FOR EACH ROW WHEN (NEW.created_by_user_id IS NOT NULL) EXECUTE FUNCTION vm_stage_directory_review('entity');

CREATE OR REPLACE TRIGGER vm_stage_person_review AFTER INSERT ON contactos
FOR EACH ROW WHEN (NEW.created_by_user_id IS NOT NULL) EXECUTE FUNCTION vm_stage_directory_review('person');
