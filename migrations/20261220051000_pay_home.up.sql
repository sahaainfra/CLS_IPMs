ALTER TABLE pay_periods ADD COLUMN wages_paise INTEGER CHECK(wages_paise>=0);
ALTER TABLE pay_periods ADD COLUMN staff_paise INTEGER CHECK(staff_paise>=0);
ALTER TABLE pay_periods ADD COLUMN contributions_paise INTEGER CHECK(contributions_paise>=0);
UPDATE ui_navigation_entries SET id='/pay/home',label='Payroll',permission='pay.payroll.view',flag='ff.pay.p0801' WHERE id='/payroll';
