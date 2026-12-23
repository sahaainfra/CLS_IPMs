-- Retain historic approvals and evidence.
UPDATE ui_navigation_entries SET menu=0 WHERE id IN ('/plan/material-plan','/plan/photos','/plan/reports');
