import { apiHandler, one } from "@/server/api";
import { requireDashboardPermission } from "@/server/auth";
import { zohoInvoicePdf } from "@/server/zoho";

export default apiHandler<never>({ methods: ["GET"], roles: ["PRINCIPAL"] }, async (req, res, { user }) => {
  await requireDashboardPermission(user!, "Finance");
  const id = one(req.query.id);
  if (!id) throw new Error("Invoice ID is required.");
  const pdf = await zohoInvoicePdf(id);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="zoho-invoice-${id}.pdf"`);
  res.status(200).send(pdf as never);
});
