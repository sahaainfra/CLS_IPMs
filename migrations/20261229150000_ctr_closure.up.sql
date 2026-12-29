-- The final measurement, the return of a guarantee, and the pages of the closing.
ALTER TABLE ctr_measurements ADD COLUMN final INTEGER NOT NULL DEFAULT 0 CHECK(final IN (0,1));
ALTER TABLE ctr_sub_guarantees ADD COLUMN returned_on TEXT;
CREATE INDEX IF NOT EXISTS ctr_closures_order_idx ON ctr_closures(work_order_id,kind,state);
-- With the closing checklist switched off a work order closes on the step of the Project Manager.
UPDATE wf_definitions SET active=0 WHERE id='CTR_WO_CLOSE:1';
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 VALUES ('CTR_WO_CLOSE:2','CTR_WO_CLOSE',2,'[{"code": "SE", "role": "SE", "label": "Final measurement", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}]',1,'2026-12-29','migration','2026-12-29','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/closing',group_name,group_order,'Close the work order','ctr.closure.view','folder','ff.ctr.p1715',0,47,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/no-dues',group_name,group_order,'No dues','ctr.closure.view','folder','ff.ctr.p1715',1,48,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/completion-certificates',group_name,group_order,'Completion certificates','ctr.closure.view','folder','ff.ctr.p1715',1,49,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
