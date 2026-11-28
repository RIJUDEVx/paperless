# PDF bytes live in Postgres, in their own table, for now

The worker runs in a different container from the server, and the brief makes Postgres the system of record. So the uploaded PDF is stored as `bytea` in a `version_file` table keyed by version, with no shared volume and no object store to run in compose. It sits in its own table so that list, detail and snapshot queries cannot fetch megabytes by accident. Uploads are capped at 10 MB.

## Consequences

Moving to object storage (S3 or R2, with the key on the version) is planned. It is triggered by database size, backup time, or more than a handful of concurrent uploads. Only `version_file` and the PDF endpoint change.
