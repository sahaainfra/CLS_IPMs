const flag = "ff.ops.super";
export const operationsPages = [
  {
    path: "/admin/super",
    api: "admin/super/home",
    permission: "admin.super.view",
    flag,
  },
  {
    path: "/admin/it-requisitions",
    api: "iam/requisitions",
    permission: "iam.requisition.view",
    flag,
  },
  {
    path: "/admin/backups",
    api: "ops/backups",
    permission: "ops.backup.project.view",
    flag,
  },
];
