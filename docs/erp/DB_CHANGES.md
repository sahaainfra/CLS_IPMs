# Database changes

| Migration | Objects and purpose | Rollback |
| --- | --- | --- |
| 20261218144624_core_foundation | core_companies, core_feature_flags, core_demo_records and core_audit, with indexes on company foreign keys. The runner maintains core_migrations separately. | Removes these four foundation tables in dependency order. Use only on disposable databases or after backup. |
| 20261218144625_core_flags_fullstack_steps_1_14 | Twelve rows across four implemented gates. One default OFF and two environment overrides ON per flag. | Deletes only rows marked with this migration's origin. Existing rows and company settings survive. |
| 20261218150000_iam_identity | iam_roles, iam_policy, iam_users, iam_assignments, iam_sessions, iam_devices, iam_challenges, iam_backup_codes and iam_limits. Includes 30 role templates. | Removes these nine tables in dependency order. Back up identities and secrets first. |
| 20261218150001_iam_assignment_index | Index on iam_assignments.role_code for the role foreign key. | Removes that index only. |

The migration ledger stores IDs, SHA-256 checksums and UTC application times. The runner uses a single SQLite transaction per invocation. An edited or reordered migration halts the run. Demo payloads are snapshots for the initial workspace. They are separate from the operational tables that later prompts will add.
