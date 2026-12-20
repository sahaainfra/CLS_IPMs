UPDATE ui_navigation_entries SET id='/payroll',permission='pay.payroll.create',flag='ff.ui.p0307' WHERE id='/pay/home';
ALTER TABLE pay_periods DROP COLUMN contributions_paise;
ALTER TABLE pay_periods DROP COLUMN staff_paise;
ALTER TABLE pay_periods DROP COLUMN wages_paise;
