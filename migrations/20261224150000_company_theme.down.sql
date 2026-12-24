DELETE FROM ui_navigation_entries WHERE id='/admin/theme';
DELETE FROM core_feature_flags WHERE flag='ff.core.theme' AND origin='20261224150000_company_theme';
ALTER TABLE core_company_profile DROP COLUMN theme;
