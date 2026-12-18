INSERT OR IGNORE INTO core_feature_flags
  (id, flag, scope, target, enabled, origin, created_at, created_by, updated_at, updated_by)
SELECT flag || ':' || scope || ':' || target, flag, scope, target, enabled,
  '20261218144625_core_flags_fullstack_steps_1_14', '2026-12-18T14:46:25Z', 'migration', '2026-12-18T14:46:25Z', 'migration'
FROM (SELECT 'ff.core.p0103' AS flag UNION ALL SELECT 'ff.iam.p0203'
      UNION ALL SELECT 'ff.ui.p0307' UNION ALL SELECT 'ff.hr.p0701') AS flags
CROSS JOIN (SELECT 'default' AS scope, '*' AS target, 0 AS enabled
      UNION ALL SELECT 'environment','development',1
      UNION ALL SELECT 'environment','test',1) AS defaults;
