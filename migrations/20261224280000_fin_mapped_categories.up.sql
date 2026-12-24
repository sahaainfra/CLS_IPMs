-- The Item Master categories that a finance mapping covers, as a list of codes.
ALTER TABLE fin_category_mappings ADD COLUMN item_categories TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(item_categories));
