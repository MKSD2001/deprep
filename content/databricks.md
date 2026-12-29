# Databricks | Platforms | Delta Lake, medallion layers, Auto Loader, pipelines, Unity Catalog and tuning.
## LESSONS
### The lakehouse in one picture
Your data stays in cloud storage as open files. Databricks adds tables, compute and governance on top.

| Layer | What it is |
|---|---|
| Storage | Parquet files in S3, ADLS or GCS |
| Table format | **Delta Lake**: a transaction log over the files |
| Governance | **Unity Catalog**: `catalog.schema.table`, permissions, lineage |
| Compute | Job compute, all-purpose clusters, SQL warehouses, serverless |
| Orchestration | Lakeflow Jobs (you will still hear "Workflows") |

- **All-purpose compute** is for exploring in notebooks. **Job compute** starts for one job, then stops, and costs less per unit.
- **Photon** is the native engine that speeds up SQL and DataFrame work.

### Delta Lake: how it works
A Delta table is a folder of Parquet files plus `_delta_log`. Each commit adds a log entry that lists the files added and removed. Readers use the log to know which files count.

That gives you:

- **ACID** commits, so readers never see half a write.
- **Time travel** to an older version, while its files still exist.
- **Schema enforcement**: a write with unexpected columns fails unless you allow evolution.
- `MERGE`, `UPDATE` and `DELETE` on a data lake.

```sql History and recovery
DESCRIBE HISTORY silver.orders;
SELECT * FROM silver.orders VERSION AS OF 12;
RESTORE TABLE silver.orders TO VERSION AS OF 12;
```
### Medallion layers
| Layer | Holds | Rule |
|---|---|---|
| Bronze | Raw data as it arrived, plus load time and file name | Append only, replayable |
| Silver | Cleaned, typed, deduplicated, joined | One trusted version |
| Gold | Business tables: facts, dimensions, aggregates | Built for a use case |

Keep bronze so you can rebuild silver when logic changes, without asking the source system again.
### Auto Loader: incremental file loads
Auto Loader finds new files and loads each one once, tracking them in the checkpoint.
```python New files to bronze
(spark.readStream
    .format("cloudFiles")
    .option("cloudFiles.format", "json")
    .option("cloudFiles.schemaLocation", "/Volumes/main/bronze/_schemas/orders")
    .load("/Volumes/main/landing/orders")
    .selectExpr("*", "_metadata.file_path AS source_file", "current_timestamp() AS loaded_at")
    .writeStream
    .option("checkpointLocation", "/Volumes/main/bronze/_chk/orders")
    .option("mergeSchema", "true")
    .trigger(availableNow=True)
    .toTable("main.bronze.orders"))
```
- Values that do not fit the schema go to the `_rescued_data` column, so nothing is lost.
- `COPY INTO` is the simpler SQL choice for smaller, less frequent loads.

### Upserts with MERGE
```sql Safe to re-run
MERGE INTO silver.customers t
USING (
  SELECT * FROM bronze.customer_changes
  WHERE batch_id = :batch_id
  QUALIFY ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC) = 1
) s
ON t.customer_id = s.customer_id
WHEN MATCHED AND s.op = 'D' AND s.updated_at > t.updated_at THEN DELETE
WHEN MATCHED AND s.updated_at > t.updated_at THEN UPDATE SET *
WHEN NOT MATCHED AND s.op <> 'D' THEN INSERT *;
```
Three habits: dedupe the source, check that the incoming row is newer, and limit the target scan with a filter on the clustering column where you can.

**Change Data Feed** records row-level changes in a Delta table, so the next layer reads only what changed. Turn it on with `delta.enableChangeDataFeed = true`.
### Declarative pipelines
You declare the tables you want. The platform works out order, retries, infrastructure and quality checks. The product was called **Delta Live Tables (DLT)** and now goes by names such as Lakeflow Spark Declarative Pipelines. You will hear all of them.
```sql Streaming table with a quality rule
CREATE OR REFRESH STREAMING TABLE silver_orders (
  CONSTRAINT valid_id EXPECT (order_id IS NOT NULL) ON VIOLATION DROP ROW
) AS
SELECT order_id, customer_id, CAST(amount AS DECIMAL(12,2)) AS amount
FROM STREAM(bronze_orders);

CREATE OR REFRESH MATERIALIZED VIEW gold_revenue AS
SELECT customer_id, SUM(amount) AS revenue
FROM silver_orders GROUP BY customer_id;
```
- **Streaming table**: processes each new row once. Best for append-only input.
- **Materialized view**: always matches its query. Best for joins and aggregates.
- **Expectations**: warn and keep the row, drop the row, or fail the update.

### Layout and tuning
- **Liquid clustering** (`CLUSTER BY`) is what Databricks recommends for new tables. It replaces partitioning and `ZORDER`, and you can change the keys later.
- `OPTIMIZE` merges small files and applies clustering.
- `VACUUM` deletes files the table no longer uses, once they are older than the retention period (7 days by default). Time travel to versions that need them stops working.
- **Predictive optimization** can run this maintenance for you on managed tables.
- **Deletion vectors** mark rows as deleted without rewriting the file at once.

```sql
CREATE TABLE gold.sales (sale_id BIGINT, store_id INT, sale_date DATE, amount DECIMAL(12,2))
CLUSTER BY (sale_date, store_id);

OPTIMIZE gold.sales;
```
### Unity Catalog
One place for permissions, lineage and discovery across workspaces.

- Three-level names: `catalog.schema.object`.
- To read a table, a user needs `USE CATALOG`, `USE SCHEMA` and `SELECT`.
- **Managed tables**: Databricks looks after the files. **External tables**: you choose the location, and dropping the table leaves the files.
- **Volumes** govern files that are not tables.
- Row filters and column masks limit what each person sees.

```sql
GRANT USE CATALOG ON CATALOG main TO `analysts`;
GRANT USE SCHEMA, SELECT ON SCHEMA main.gold TO `analysts`;
```
## CHEAT
### Delta commands
History :: `DESCRIBE HISTORY t`
Old version :: `SELECT * FROM t VERSION AS OF 5`
Undo :: `RESTORE TABLE t TO VERSION AS OF 5`
Compact :: `OPTIMIZE t`
Delete old files :: `VACUUM t`
Replace one slice :: `INSERT INTO t REPLACE WHERE day = '2024-03-01' SELECT ...`
Row changes :: `SELECT * FROM table_changes('t', 5)`
Fast copy :: `CREATE TABLE b SHALLOW CLONE a`
### Choose the ingestion
Many files, all the time :: Auto Loader
A few files, plain SQL :: `COPY INTO`
SaaS apps and databases :: Lakeflow Connect
Kafka or Event Hubs :: Structured Streaming
### Choose the compute
Notebook exploring :: All-purpose or serverless
Scheduled pipeline :: Job compute or serverless jobs
BI and SQL :: SQL warehouse
### Expectations
`EXPECT (...)` :: Keep the row, record the failure
`ON VIOLATION DROP ROW` :: Drop bad rows
`ON VIOLATION FAIL UPDATE` :: Stop the pipeline
## TRAPS
### VACUUM with a very short retention
```sql
VACUUM silver.orders RETAIN 0 HOURS;
```
WHY: It deletes files that running queries, slow streams and time travel still need. Delta blocks this by default for that reason.
RIGHT
```sql
VACUUM silver.orders;   -- default: 7 days
```
### Partitioning by a high-cardinality column
```sql
CREATE TABLE sales (...) PARTITIONED BY (customer_id);
```
WHY: You get a folder per customer and a very large number of tiny files. Reads and metadata both slow down.
RIGHT
```sql
CREATE TABLE sales (...) CLUSTER BY (customer_id);
```
### Two streams sharing one checkpoint
```python
.option("checkpointLocation", "/chk/shared")   # used by two streams
```
WHY: A checkpoint stores the progress of one query. Sharing it breaks both or skips data.
RIGHT
```python
.option("checkpointLocation", "/chk/orders_to_silver")
```
### Assuming primary keys are enforced
```sql
ALTER TABLE dim_customer ADD CONSTRAINT pk PRIMARY KEY (customer_id);
```
WHY: Primary and foreign keys in Unity Catalog are informational. Duplicates still load. `NOT NULL` and `CHECK` constraints are enforced.
RIGHT
```sql
-- MERGE on the key, and test for duplicates
SELECT customer_id FROM dim_customer GROUP BY customer_id HAVING COUNT(*) > 1;
```
### Production jobs on all-purpose clusters
```yaml
existing_cluster_id: shared-team-cluster
```
WHY: It costs more per unit, other users compete for memory, and someone's library change can break your job.
RIGHT
```yaml
job_clusters:
  - job_cluster_key: etl
    new_cluster: {num_workers: 4}   # plus Spark version and node type
```
### A streaming read from a table that gets updates
```python
spark.readStream.table("silver.customers")   # target of MERGE
```
WHY: A plain Delta stream expects appended data. An update or delete in the source makes it fail.
RIGHT
```python
spark.readStream.option("readChangeFeed", "true").table("silver.customers")
```
## QA
Q: What is Delta Lake and how is it different from Parquet?
Parquet is a file format. Delta is a table format: Parquet files plus a transaction log. The log adds ACID commits, time travel, schema enforcement, `MERGE` and file statistics for skipping.
Q: Explain the medallion architecture.
Bronze keeps raw data for replay. Silver is cleaned, typed and deduplicated. Gold is modelled for business use. The value is clear ownership and the ability to rebuild. It is a guide, and small projects can use fewer layers.
Q: Auto Loader or COPY INTO?
Both load each file once. Auto Loader scales to very large numbers of files, supports schema evolution and can run continuously. `COPY INTO` is plain SQL and suits smaller, occasional loads.
Q: What does OPTIMIZE do, and what does VACUUM do?
`OPTIMIZE` rewrites small files into larger ones and applies clustering. The old files stay for time travel. `VACUUM` later deletes files that are no longer referenced and past retention.
Q: What is liquid clustering, and why use it over partitions?
It groups similar rows in the same files by the keys you choose, without folders. It handles high-cardinality columns and skew, works incrementally, and lets you change keys without rewriting the whole table.
Q: How do two writers avoid corrupting a Delta table?
Delta uses optimistic concurrency. Each writer checks at commit time whether another commit changed files it depends on. If so, it fails with a conflict and you retry. Reduce conflicts by writing to separate slices of data.
Q: How would you build a CDC pipeline on Databricks?
Land the changes in bronze as append only. Pick the latest change per key, then `MERGE` into silver with deletes and a sequence check. In a declarative pipeline, `AUTO CDC` (earlier called `APPLY CHANGES`) handles ordering and SCD type 1 or 2 for you.
Q: Streaming table or materialized view?
A streaming table reads each input row once, so it suits append-only sources. A materialized view gives the result as if the full query had just run, so it suits aggregates and joins where the inputs can change.
Q: How do you cut a Databricks bill?
- Move scheduled work off all-purpose compute.
- Set auto-termination and right-size the cluster.
- Load incrementally with `availableNow`.
- Fix skew and small files first, since they waste the most.
- Tag jobs and read the usage system tables to find the expensive ones.
Q: How do you deploy to production?
Keep code in Git and define jobs and pipelines with Declarative Automation Bundles (previously Databricks Asset Bundles). CI runs tests and deploys the same bundle to dev, test and production with different settings. Run production as a service principal.
Q: Managed or external tables?
Managed by default: Unity Catalog looks after storage, clean-up and optimization. External when other tools must own or write to that exact path.
## QUIZ
? What makes a folder of Parquet files a Delta table?
- A Hive partition
+ The `_delta_log` transaction log
- A `.crc` file
- A cluster setting
> The log lists which files belong to each version.
? After `OPTIMIZE`, why did storage go up?
- It duplicates every row in the table
+ Old files stay until `VACUUM` removes them
- It turns off compression
- It adds indexes
> They support time travel and running queries.
? What does Databricks recommend for the layout of new tables?
- `PARTITIONED BY` customer
- `ZORDER` only
+ Liquid clustering
- Bucketing
> Use `CLUSTER BY`. Keys can be changed later.
? What does a user need to query `main.gold.sales`?
- Only `SELECT`
+ `USE CATALOG`, `USE SCHEMA` and `SELECT`
- Workspace admin
- `MODIFY`
> Access is checked at each level.
? Where does bronze data get cleaned?
- In bronze, at load
+ On the way to silver
- In the BI tool
- In the source system
> Bronze stays raw so you can replay it.
? What does `ON VIOLATION DROP ROW` do?
- Fails the pipeline
- Drops the table
+ Removes bad rows and records how many
- Only logs a warning
> With no action given, bad rows are kept and counted.
? Which trigger processes all waiting data and then stops?
- `processingTime="1 minute"`
- `continuous`
+ `availableNow=True`
- `once a day`
> It suits scheduled jobs that want streaming's file tracking.
? Is a `PRIMARY KEY` enforced in Unity Catalog?
- Yes, always
+ No, it is informational
- Only on gold tables
- Only with Photon
> The optimizer may use it, so a false key can even give wrong results if you mark it `RELY`.
? What is the purpose of `_rescued_data`?
- It stores deleted rows
- It backs up the table
+ It keeps values that did not fit the schema
- It stores the checkpoint
> Nothing is lost when a source changes.
