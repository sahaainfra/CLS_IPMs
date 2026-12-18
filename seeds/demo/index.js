import { seedTwoProjects } from "./two-projects.js";
export function loadDemo(env = process.env) {
  const db = new Map();
  seedTwoProjects(db, env);
  return db;
}
