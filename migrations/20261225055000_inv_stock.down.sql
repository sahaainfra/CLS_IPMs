DELETE FROM ui_navigation_entries WHERE id IN ('/inv/stock','/inv/items','/inv/reorder');
DELETE FROM core_feature_flags WHERE flag='ff.inv.p1606' AND origin='20261225055000_inv_stock';
DROP TABLE IF EXISTS inv_reorder_suggestions;
