CREATE TABLE IF NOT EXISTS hr_employee_documents (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),employee_id TEXT NOT NULL REFERENCES hr_people(id),
 kind TEXT NOT NULL,file_id TEXT NOT NULL UNIQUE REFERENCES core_files(id),valid_to TEXT,
 check_state TEXT NOT NULL CHECK(check_state IN ('PRESENT','VERIFIED','REJECTED')),verified_by TEXT,verified_at TEXT,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,CHECK(verified_by IS NULL OR verified_by<>created_by)
);
CREATE INDEX IF NOT EXISTS hr_document_company ON hr_employee_documents(company_id,valid_to);
CREATE INDEX IF NOT EXISTS hr_document_employee ON hr_employee_documents(employee_id,kind);
CREATE TABLE IF NOT EXISTS hr_site_fences (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 lat INTEGER NOT NULL,lng INTEGER NOT NULL,radius_m INTEGER NOT NULL CHECK(radius_m>0),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),UNIQUE(company_id,project_id)
);
CREATE INDEX IF NOT EXISTS hr_fence_project ON hr_site_fences(project_id);
CREATE TABLE IF NOT EXISTS hr_punch_evidence (
 id TEXT PRIMARY KEY REFERENCES hr_punches(id),company_id TEXT NOT NULL REFERENCES core_companies(id),
 lat INTEGER NOT NULL,lng INTEGER NOT NULL,accuracy_m INTEGER NOT NULL,inside INTEGER NOT NULL CHECK(inside IN (0,1)),
 phone_time TEXT NOT NULL, selfie_id TEXT UNIQUE REFERENCES core_files(id),consent INTEGER NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS hr_evidence_company ON hr_punch_evidence(company_id);
INSERT INTO core_photo_purposes(id,code,label,created_at,updated_at,created_by,updated_by)
VALUES('ATTENDANCE','ATTENDANCE','Attendance','2026-12-20','2026-12-20','migration','migration') ON CONFLICT(code) DO NOTHING;
INSERT INTO hr_employee_documents(id,company_id,employee_id,kind,file_id,check_state,created_at,created_by,updated_at,updated_by)
SELECT l.id,l.company_id,l.entity_id,l.kind,l.file_id,'PRESENT',l.created_at,l.created_by,l.updated_at,l.updated_by
FROM core_record_files l JOIN hr_people p ON p.id=l.entity_id AND p.company_id=l.company_id
WHERE l.entity_type='hr_employee' AND l.deleted_at IS NULL ON CONFLICT(file_id) DO NOTHING;
