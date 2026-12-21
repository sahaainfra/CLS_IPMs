ALTER TABLE mdm_items ADD COLUMN machine_type TEXT CHECK(machine_type IN ('EXC','BHL','CRN','TIP','TMX','ROL','GRD','BPL','DGS','WTK','CPM','MCH'));
CREATE INDEX mdm_equipment_types ON mdm_items(company_id,project_id,machine_type);
