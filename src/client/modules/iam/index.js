import { lazy as lazyPage } from "react";
const Page = lazyPage(() =>
  import("./home/IamHomePage.jsx").then((m) => ({ default: m.IamHomePage })),
);
export const iam = [
  ["/iam/home", "Users and access home", "iam.user"],
  ["/welcome", "Welcome", "home"],
  ["/account/profile", "My Profile", "home"],
  ["/account/security", "Security & MFA", "home"],
  ["/account/sessions", "My Sessions", "home"],
  ["/admin/users", "Users", "iam.user"],
  ["/admin/roles", "Roles", "iam.role"],
  ["/admin/assignments", "Assignments", "iam.assignment"],
  ["/admin/effective-access", "Effective Permissions", "iam.assignment"],
  ["/admin/security/policy", "Authentication Policy", "iam.security"],
  ["/admin/organisation", "Organisation", "org"],
  ["/admin/projects", "Projects & Sites", "org"],
  ["/admin/org-chart", "Organisation Chart", "org"],
  ["/admin/cost-centres", "Cost & Profit Centres", "org"],
  ["/admin/security/login-history", "Login History", "iam.security"],
].map(([path, label, key]) => ({
  path,
  ...(path === "/iam/home" ? { Page, icon: "settings" } : {}),
  label,
  permission: key === "home" ? key : key + ".view",
  flag: key === "iam.user" ? "ff.iam.p0203" : "",
}));
