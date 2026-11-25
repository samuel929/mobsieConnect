CREATE TABLE IF NOT EXISTS shop_product_branches (
  product_id uuid NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, branch_id)
);

CREATE INDEX IF NOT EXISTS shop_product_branches_branch_idx
  ON shop_product_branches (branch_id, product_id);

-- Existing products were historically available in every campus shop.
INSERT INTO shop_product_branches (product_id, branch_id)
SELECT product.id, branch.id
FROM shop_products product
JOIN branches branch ON branch.tenant_id = product.tenant_id
WHERE product.deleted_at IS NULL AND branch.status <> 'INACTIVE'
ON CONFLICT DO NOTHING;
