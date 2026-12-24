-- ERP-013: lists that sorted the whole table read these in order instead.
CREATE INDEX IF NOT EXISTS wf_outbox_latest ON wf_outbox(company_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS core_posting_queue_latest ON core_posting_queue(company_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS wf_queries_task ON wf_queries(task_id);
