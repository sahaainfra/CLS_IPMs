-- ERP-098 · Site work approvals. Closing a work item goes through the one
-- approval engine: the person who has the work sends its proof, and the reviewer
-- who is named on the item confirms it. Provisional until Step 24, as the other
-- chains of Site work: the rows of wf_definitions decide.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_WORK_ITEM:1','SITE_WORK_ITEM',1,'[{"code":"REVIEWER","role":"CM,PM,SE,SUPERVISOR,PD,DIR,PLAN,SK","label":"Reviewer check"}]',1,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='SITE_WORK_ITEM:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
-- A spoken note in the thread of a record is a file of its own kind, so that it
-- never stands where a photo is asked for.
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('VOICE_NOTE','VOICE_NOTE','Voice note','2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
