INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/settings/words','Administration',19,'Words','core.words.view','settings','ff.core.words2',1,234,'2026-12-26','2026-12-26','migration','migration')
ON CONFLICT DO NOTHING;
