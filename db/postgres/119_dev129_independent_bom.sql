-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; independent BOM identity, revisions, work and review
-- compatibility: additive
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

CREATE TABLE ai_pdm_core.pdm_boms (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES ai_pdm_core.companies(id),
  mother_part_id text NOT NULL REFERENCES ai_pdm_core.part_numbers(id),
  created_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id,id), UNIQUE(company_id,mother_part_id)
);

CREATE TABLE ai_pdm_core.pdm_bom_revisions (
  id text PRIMARY KEY, company_id text NOT NULL, bom_id text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('research','formal','retained','cancelled')),
  major integer NOT NULL CHECK(major>=0), minor integer NOT NULL CHECK(minor>=0),
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  content_hash text NOT NULL CHECK(content_hash ~ '^[0-9a-f]{64}$'),
  opening_revision_id text,
  review_id text, review_attempt integer,
  created_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((kind='formal' AND major>0 AND minor=0) OR (kind<>'formal' AND minor>0)),
  CHECK((review_id IS NULL AND review_attempt IS NULL) OR (review_id IS NOT NULL AND review_attempt>0)),
  CHECK((kind IN ('research','formal') AND review_id IS NOT NULL) OR (kind IN ('retained','cancelled') AND review_id IS NULL)),
  UNIQUE(company_id,id), UNIQUE(company_id,bom_id,id), UNIQUE(company_id,bom_id,major,minor),
  FOREIGN KEY(company_id,bom_id) REFERENCES ai_pdm_core.pdm_boms(company_id,id),
  FOREIGN KEY(company_id,bom_id,opening_revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id)
);

CREATE TABLE ai_pdm_core.pdm_bom_works (
  id text PRIMARY KEY, company_id text NOT NULL, bom_id text NOT NULL,
  work_kind text NOT NULL DEFAULT 'draft' CHECK(work_kind IN ('draft','correction')),
  status text NOT NULL DEFAULT 'editing' CHECK(status IN ('editing','reviewing','cancelled','retained','released')),
  major integer NOT NULL CHECK(major>=0), minor integer NOT NULL CHECK(minor>0),
  row_version integer NOT NULL DEFAULT 1 CHECK(row_version>0),
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  opening_revision_id text, correction_source_revision_id text,
  created_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  updated_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((work_kind='draft' AND correction_source_revision_id IS NULL) OR
        (work_kind='correction' AND correction_source_revision_id IS NOT NULL)),
  UNIQUE(company_id,id), UNIQUE(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id) REFERENCES ai_pdm_core.pdm_boms(company_id,id),
  FOREIGN KEY(company_id,bom_id,opening_revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id,correction_source_revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id)
);
CREATE UNIQUE INDEX pdm_bom_one_open_draft ON ai_pdm_core.pdm_bom_works(company_id,bom_id)
  WHERE work_kind='draft' AND status IN ('editing','reviewing');
CREATE UNIQUE INDEX pdm_bom_draft_version ON ai_pdm_core.pdm_bom_works(company_id,bom_id,major,minor) WHERE work_kind='draft';
CREATE UNIQUE INDEX pdm_bom_one_open_correction ON ai_pdm_core.pdm_bom_works(company_id,bom_id,correction_source_revision_id)
  WHERE work_kind='correction' AND status IN ('editing','reviewing');

CREATE TABLE ai_pdm_core.pdm_bom_reviews (
  id text PRIMARY KEY, company_id text NOT NULL, bom_id text NOT NULL,
  purpose text NOT NULL CHECK(purpose IN ('research','formal')),
  status text NOT NULL CHECK(status IN ('reviewing','returned','withdrawn','released')),
  source_work_id text, source_revision_id text, correction_work_id text,
  source_major integer NOT NULL CHECK(source_major>=0), source_minor integer NOT NULL CHECK(source_minor>0),
  current_attempt integer NOT NULL CHECK(current_attempt>0),
  row_version integer NOT NULL DEFAULT 1 CHECK(row_version>0),
  submitted_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  updated_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((source_work_id IS NOT NULL AND source_revision_id IS NULL) OR
        (source_work_id IS NULL AND source_revision_id IS NOT NULL)),
  CHECK(purpose='formal' OR source_work_id IS NOT NULL),
  CHECK(correction_work_id IS NULL OR (purpose='formal' AND source_revision_id IS NOT NULL)),
  UNIQUE(company_id,id), UNIQUE(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id) REFERENCES ai_pdm_core.pdm_boms(company_id,id),
  FOREIGN KEY(company_id,bom_id,source_work_id) REFERENCES ai_pdm_core.pdm_bom_works(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id,source_revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id,correction_work_id) REFERENCES ai_pdm_core.pdm_bom_works(company_id,bom_id,id)
);
CREATE UNIQUE INDEX pdm_bom_one_formal_review ON ai_pdm_core.pdm_bom_reviews(company_id,bom_id)
  WHERE purpose='formal' AND status IN ('reviewing','returned');
CREATE UNIQUE INDEX pdm_bom_one_source_review ON ai_pdm_core.pdm_bom_reviews(company_id,bom_id,purpose,source_major,source_minor)
  WHERE status IN ('reviewing','returned');
CREATE UNIQUE INDEX pdm_bom_one_work_review ON ai_pdm_core.pdm_bom_reviews(company_id,source_work_id)
  WHERE source_work_id IS NOT NULL AND status IN ('reviewing','returned');

CREATE TABLE ai_pdm_core.pdm_bom_review_attempts (
  company_id text NOT NULL, review_id text NOT NULL, attempt integer NOT NULL CHECK(attempt>0),
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  content_hash text NOT NULL CHECK(content_hash ~ '^[0-9a-f]{64}$'),
  comparison_revision_id text,
  submitted_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(company_id,review_id,attempt),
  FOREIGN KEY(company_id,review_id) REFERENCES ai_pdm_core.pdm_bom_reviews(company_id,id)
);
ALTER TABLE ai_pdm_core.pdm_bom_reviews ADD CONSTRAINT pdm_bom_current_attempt
  FOREIGN KEY(company_id,id,current_attempt) REFERENCES ai_pdm_core.pdm_bom_review_attempts(company_id,review_id,attempt)
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE ai_pdm_core.pdm_bom_revisions ADD CONSTRAINT pdm_bom_release_attempt
  FOREIGN KEY(company_id,review_id,review_attempt) REFERENCES ai_pdm_core.pdm_bom_review_attempts(company_id,review_id,attempt);
CREATE UNIQUE INDEX pdm_bom_one_release_per_attempt ON ai_pdm_core.pdm_bom_revisions(company_id,review_id,review_attempt)
  WHERE review_id IS NOT NULL;

-- One effective formal definition per mother. Historical revisions never change.
CREATE TABLE ai_pdm_core.pdm_bom_effective (
  company_id text NOT NULL, bom_id text NOT NULL, revision_id text NOT NULL,
  PRIMARY KEY(company_id,bom_id),
  FOREIGN KEY(company_id,bom_id,revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id)
);
CREATE TABLE ai_pdm_core.pdm_bom_events (
  id text PRIMARY KEY, company_id text NOT NULL, bom_id text NOT NULL,
  event_type text NOT NULL, work_id text, revision_id text, review_id text,
  actor_id text NOT NULL REFERENCES ai_pdm_core.users(id),
  detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(company_id,bom_id) REFERENCES ai_pdm_core.pdm_boms(company_id,id),
  FOREIGN KEY(company_id,bom_id,work_id) REFERENCES ai_pdm_core.pdm_bom_works(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id,revision_id) REFERENCES ai_pdm_core.pdm_bom_revisions(company_id,bom_id,id),
  FOREIGN KEY(company_id,bom_id,review_id) REFERENCES ai_pdm_core.pdm_bom_reviews(company_id,bom_id,id)
);

-- Preserve exact legacy bytes before adopting them into independent work.
-- Unresolved mothers/configurations remain explicit pending sources, never fake releases.
CREATE TABLE ai_pdm_core.pdm_bom_legacy_sources (
  company_id text NOT NULL, source_id text NOT NULL, source_version integer NOT NULL,
  source_work_id text NOT NULL, source_package_id text NOT NULL,
  raw_source jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(company_id,source_id,source_version)
);
INSERT INTO ai_pdm_core.pdm_bom_legacy_sources
  (company_id,source_id,source_version,source_work_id,source_package_id,raw_source)
SELECT analysis.company_id,analysis.id,analysis.draft_version,package.work_id,package.id,
  jsonb_build_object('result',analysis.result_json,'overrides',analysis.overrides_json,
    'comparison',analysis.comparison_json,'configurations',package.configurations_json,
    'selectionVersion',analysis.selection_version,'revisionId',package.revision_id,'status',analysis.status)
FROM ai_pdm_core.drawing_assembly_analysis analysis
JOIN ai_pdm_core.drawing_assembly_packages package ON package.company_id=analysis.company_id AND package.id=analysis.package_id
ON CONFLICT DO NOTHING;
CREATE TABLE ai_pdm_core.pdm_bom_legacy_adoptions (
  company_id text NOT NULL, source_id text NOT NULL, source_version integer NOT NULL, configuration text NOT NULL,
  bom_id text NOT NULL, work_id text NOT NULL, adopted_by text NOT NULL REFERENCES ai_pdm_core.users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(company_id,source_id,source_version,configuration),
  FOREIGN KEY(company_id,source_id,source_version) REFERENCES ai_pdm_core.pdm_bom_legacy_sources(company_id,source_id,source_version),
  FOREIGN KEY(company_id,bom_id,work_id) REFERENCES ai_pdm_core.pdm_bom_works(company_id,bom_id,id)
);

CREATE FUNCTION ai_pdm_core.guard_independent_bom_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
BEGIN
  IF TG_TABLE_NAME IN ('pdm_bom_revisions','pdm_bom_review_attempts','pdm_bom_events','pdm_bom_legacy_sources','pdm_bom_legacy_adoptions') THEN
    RAISE EXCEPTION 'PDM_BOM_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  ELSIF TG_TABLE_NAME='pdm_boms' THEN
    IF NOT EXISTS(SELECT 1 FROM ai_pdm_core.part_numbers part WHERE part.id=NEW.mother_part_id AND part.company_id=NEW.company_id) THEN
      RAISE EXCEPTION 'PDM_BOM_MOTHER_COMPANY_MISMATCH' USING ERRCODE='23514';
    END IF;
    IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'PDM_BOM_IDENTITY_IMMUTABLE' USING ERRCODE='23514'; END IF;
  ELSIF TG_TABLE_NAME='pdm_bom_effective' THEN
    IF NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_revisions revision WHERE revision.id=NEW.revision_id
      AND revision.company_id=NEW.company_id AND revision.bom_id=NEW.bom_id AND revision.kind='formal') THEN
      RAISE EXCEPTION 'PDM_BOM_EFFECTIVE_FORMAL_REQUIRED' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='pdm_bom_works' THEN
    IF ROW(NEW.id,NEW.company_id,NEW.bom_id,NEW.work_kind,NEW.major,NEW.minor,NEW.opening_revision_id,NEW.correction_source_revision_id)
      IS DISTINCT FROM ROW(OLD.id,OLD.company_id,OLD.bom_id,OLD.work_kind,OLD.major,OLD.minor,OLD.opening_revision_id,OLD.correction_source_revision_id) THEN
      RAISE EXCEPTION 'PDM_BOM_WORK_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
    END IF;
    IF OLD.status IN ('cancelled','retained','released') OR
      (OLD.status<>'editing' AND NEW.payload IS DISTINCT FROM OLD.payload) OR NEW.row_version<>OLD.row_version+1 THEN
      RAISE EXCEPTION 'PDM_BOM_WORK_NOT_EDITABLE' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='pdm_bom_reviews' THEN
    IF (NEW.source_work_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_works work
      WHERE work.id=NEW.source_work_id AND work.company_id=NEW.company_id AND work.bom_id=NEW.bom_id
        AND work.major=NEW.source_major AND work.minor=NEW.source_minor)) OR
      (NEW.source_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_revisions revision
      WHERE revision.id=NEW.source_revision_id AND revision.company_id=NEW.company_id AND revision.bom_id=NEW.bom_id
        AND revision.major=NEW.source_major AND revision.minor=NEW.source_minor AND revision.kind='research')) THEN
      RAISE EXCEPTION 'PDM_BOM_REVIEW_SOURCE_MISMATCH' USING ERRCODE='23514';
    END IF;
    IF NEW.correction_work_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_works work
      WHERE work.id=NEW.correction_work_id AND work.company_id=NEW.company_id AND work.bom_id=NEW.bom_id
        AND work.work_kind='correction' AND work.correction_source_revision_id=NEW.source_revision_id
        AND work.major=NEW.source_major AND work.minor=NEW.source_minor) THEN
      RAISE EXCEPTION 'PDM_BOM_CORRECTION_SOURCE_MISMATCH' USING ERRCODE='23514';
    END IF;
    IF TG_OP='UPDATE' AND (ROW(NEW.id,NEW.company_id,NEW.bom_id,NEW.purpose,NEW.source_work_id,NEW.source_revision_id,NEW.source_major,NEW.source_minor)
      IS DISTINCT FROM ROW(OLD.id,OLD.company_id,OLD.bom_id,OLD.purpose,OLD.source_work_id,OLD.source_revision_id,OLD.source_major,OLD.source_minor)
      OR OLD.status IN ('withdrawn','released') OR NEW.row_version<>OLD.row_version+1 OR
      (OLD.correction_work_id IS NOT NULL AND NEW.correction_work_id IS DISTINCT FROM OLD.correction_work_id) OR
      NEW.current_attempt<OLD.current_attempt OR NEW.current_attempt>OLD.current_attempt+1) THEN
      RAISE EXCEPTION 'PDM_BOM_REVIEW_IDENTITY_OR_VERSION_INVALID' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;
CREATE TRIGGER pdm_bom_identity_guard BEFORE INSERT OR UPDATE ON ai_pdm_core.pdm_boms
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_independent_bom_v1();
CREATE TRIGGER pdm_bom_effective_guard BEFORE INSERT OR UPDATE ON ai_pdm_core.pdm_bom_effective
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_independent_bom_v1();
CREATE TRIGGER pdm_bom_work_guard BEFORE UPDATE ON ai_pdm_core.pdm_bom_works
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_independent_bom_v1();
CREATE TRIGGER pdm_bom_review_guard BEFORE INSERT OR UPDATE ON ai_pdm_core.pdm_bom_reviews
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_independent_bom_v1();
DO $immutable$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['pdm_bom_revisions','pdm_bom_review_attempts','pdm_bom_events','pdm_bom_legacy_sources','pdm_bom_legacy_adoptions'] LOOP
    EXECUTE format('CREATE TRIGGER pdm_bom_immutable BEFORE UPDATE OR DELETE ON ai_pdm_core.%I FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_independent_bom_v1()',table_name);
  END LOOP;
END;
$immutable$;
REVOKE ALL ON FUNCTION ai_pdm_core.guard_independent_bom_v1() FROM PUBLIC;
GRANT SELECT,INSERT ON ai_pdm_core.pdm_boms,ai_pdm_core.pdm_bom_revisions,ai_pdm_core.pdm_bom_review_attempts,
  ai_pdm_core.pdm_bom_events,ai_pdm_core.pdm_bom_legacy_sources,ai_pdm_core.pdm_bom_legacy_adoptions TO jenfu_ai_pdm_runtime;
-- PostgreSQL row locks need UPDATE on at least one column. The identity trigger
-- rejects every actual master UPDATE; this grant only enables FOR UPDATE.
GRANT UPDATE(id) ON ai_pdm_core.pdm_boms TO jenfu_ai_pdm_runtime;
GRANT SELECT,INSERT,UPDATE ON ai_pdm_core.pdm_bom_works,ai_pdm_core.pdm_bom_reviews,ai_pdm_core.pdm_bom_effective TO jenfu_ai_pdm_runtime;
COMMIT;
