-- Hire orders: the plant constraint of the look-ahead that a hire order answers.
ALTER TABLE proc_orders ADD COLUMN constraint_id TEXT REFERENCES plan_constraints(id);
CREATE INDEX proc_orders_constraint_id_idx ON proc_orders(constraint_id);
