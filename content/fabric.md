# Microsoft Fabric | Platforms | OneLake, lakehouse vs warehouse, pipelines, Direct Lake, capacity and DP-700 topics.
## LESSONS
### Fabric in one minute
Fabric is a SaaS data platform. Every workload stores its data in one lake, **OneLake**, mostly in open Delta format, and shares one pool of paid compute, the **capacity**.

| Workload | Main items |
|---|---|
| Data Factory | Pipelines, Dataflow Gen2, Copy job, mirroring |
| Data Engineering | Lakehouse, notebooks, Spark jobs |
| Data Warehouse | Warehouse (T-SQL) |
| Real-Time Intelligence | Eventstream, Eventhouse (KQL), Activator |
| Power BI | Semantic models, reports |

The order is: **tenant → capacity → workspace → item**.
### OneLake, shortcuts and mirroring
- **OneLake**: one per tenant. Each workspace is like a container and each item like a folder.
- **Shortcut**: a pointer to data in another item, ADLS, S3 and others. Nothing is copied.
- **Mirroring**: keeps a near real-time copy of a database (for example Azure SQL, Snowflake or Cosmos DB) in OneLake as Delta.

| You need | Use |
|---|---|
| Read files where they already are | Shortcut |
| Keep an operational database in sync | Mirroring |
| Transform while you move data | Pipeline, dataflow or notebook |

### Lakehouse or warehouse
| | Lakehouse | Warehouse |
|---|---|---|
| Write with | Spark, pipelines, dataflows | T-SQL, pipelines, dataflows |
| Read with | Spark and T-SQL | T-SQL, and Spark through OneLake |
| Data | Files and tables, any structure | Tables |
| Multi-table transactions | No | Yes |
| Good for | Data engineers, raw and semi-structured data | SQL teams, dimensional models |

Each lakehouse comes with a **SQL analytics endpoint**. It is read only for table data: you can create views, functions and permissions, but not `INSERT`. Both items store Delta in OneLake, so many teams use a lakehouse for bronze and silver and a warehouse for gold.
### Ingestion: which tool?
- **Pipeline with Copy activity**: large, scheduled copies and orchestration.
- **Copy job**: simple full or incremental copy with little setup.
- **Dataflow Gen2**: Power Query, low code, for analysts.
- **Notebook**: complex logic, APIs, large transformations.
- **Eventstream**: streaming data.
- `COPY INTO`: fast file load into a warehouse with T-SQL.

```text Incremental load with a watermark
1. Lookup   : read last_watermark from the control table
2. Lookup   : read MAX(updated_at) from the source
3. Copy     : WHERE updated_at > last AND updated_at <= new
4. Notebook : MERGE staging into silver on the key
5. Script   : save the new watermark, only after success
```
Use a `ForEach` activity over a table of metadata, so one pipeline loads many tables.
### Spark in Fabric
```python Upsert into a lakehouse table
from delta.tables import DeltaTable
from pyspark.sql import Window, functions as F

w = Window.partitionBy("order_id").orderBy(F.col("updated_at").desc())
latest = (spark.read.table("bronze_orders")
          .withColumn("rn", F.row_number().over(w)).filter("rn = 1").drop("rn"))

(DeltaTable.forName(spark, "silver_orders").alias("t")
    .merge(latest.alias("s"), "t.order_id = s.order_id")
    .whenMatchedUpdateAll(condition="s.updated_at > t.updated_at")
    .whenNotMatchedInsertAll()
    .execute())
```
- **Starter pools** start in seconds. **Custom pools** let you choose size. **Environments** hold libraries and Spark settings.
- **High concurrency mode** shares one session between notebooks and saves start-up time.
- **V-Order** arranges Parquet files for faster reads by Power BI and SQL. It makes writes slower, so it suits gold tables. The default depends on the workspace, so check it.
- Run `OPTIMIZE` and `VACUUM` here too.

### Warehouse T-SQL
```sql Load, build, upsert
COPY INTO dbo.stg_sales
FROM 'https://myaccount.dfs.core.windows.net/landing/sales/*.parquet'
WITH (FILE_TYPE = 'PARQUET');

CREATE TABLE dbo.fct_sales AS
SELECT s.sale_id, s.store_id, CAST(s.sale_ts AS DATE) AS sale_date, s.amount
FROM dbo.stg_sales AS s;
```
- `CTAS` is the fast way to build tables. Avoid many single-row inserts, because each one writes small files.
- `MERGE` is available. It was added after launch, so older articles say it is not.
- Primary and foreign keys must be `NOT ENFORCED`.
- There is no `QUALIFY`. Use a CTE with `ROW_NUMBER`.
- The default collation is case sensitive, unlike many SQL Servers.
- Not all T-SQL is supported. Check the "T-SQL surface area" page before you migrate.

### Direct Lake
| Mode | How it reads | Trade-off |
|---|---|---|
| Import | Copies data into memory | Fast, but needs a refresh |
| DirectQuery | Sends queries to the source | Fresh, but slower |
| Direct Lake | Loads columns straight from Delta files | Fast and fresh, with limits |

There are two kinds:

- **Direct Lake on SQL endpoints** can fall back to DirectQuery, for example for SQL views, or when row-level security is set in the SQL endpoint, or when limits are passed. Reports still work, but slower.
- **Direct Lake on OneLake** has no fallback. It can combine tables from more than one Fabric item.

Keep gold tables compact, V-Ordered and in a star schema to get good Direct Lake speed.
### Capacity, security and deployment
- Capacity comes in **F SKUs** (F2, F4, F64 and so on), measured in capacity units.
- **Bursting** lets a job use more than you bought. **Smoothing** spreads that cost over time. If you owe too much, **throttling** delays and then rejects work. Watch it in the Capacity Metrics app.
- **Workspace roles**: Admin, Member, Contributor, Viewer. Share single items when a role is too broad.
- Row, column and object-level security exist in SQL. OneLake security applies rules at the lake.
- **Git integration** for source control and **deployment pipelines** for dev, test and production. Use deployment rules or variable libraries for settings that differ.

## CHEAT
### Choose the item
Spark and files :: Lakehouse
T-SQL and multi-table transactions :: Warehouse
Logs and telemetry :: Eventhouse (KQL)
App database :: SQL database in Fabric
Copy nothing :: Shortcut
Sync a database :: Mirroring
### Notebook helpers
Files and secrets :: `notebookutils.fs.ls(path)`, `notebookutils.credentials.getSecret(url, name)`
Run another notebook :: `notebookutils.notebook.run("nb", 600, {"day": "2024-03-01"})`
Return a value :: `notebookutils.notebook.exit("ok")`
Table path :: `Tables/orders`; files: `Files/raw/`
### Warehouse
Load files :: `COPY INTO`
Build a table :: `CREATE TABLE x AS SELECT ...`
Copy without data :: `CREATE TABLE b AS CLONE OF a`
Query the past :: `OPTION (FOR TIMESTAMP AS OF '2024-03-01T10:00:00')`
### DP-700 areas (30 to 35% each)
1 :: Implement and manage an analytics solution: workspaces, security, deployment, orchestration
2 :: Ingest and transform data: batch and streaming loads
3 :: Monitor and optimize: errors, performance
Before you book :: Read the official study guide, because the skills list is updated
### KQL basics
Filter and count :: `Events | where ts > ago(1h) | summarize count() by type`
Time buckets :: `summarize avg(temp) by bin(ts, 5m)`
Latest per key :: `summarize arg_max(ts, *) by device`
## TRAPS
### Writing through the SQL analytics endpoint
```sql
INSERT INTO lakehouse.dbo.orders VALUES (1, 'paid');
```
WHY: The lakehouse SQL endpoint cannot change table data.
RIGHT
```python
new_rows.write.mode("append").saveAsTable("orders")   # or use a warehouse
```
### New lakehouse data missing in SQL
```text
The notebook wrote rows. A SQL query one second later does not see them.
```
WHY: The SQL endpoint picks up Delta changes through a metadata sync that runs in the background, so it can lag.
RIGHT
```text
Refresh the SQL endpoint metadata (button or REST API) as a pipeline step
before the SQL work, or read with Spark.
```
### Saving the watermark too early
```text
Lookup -> update watermark -> Copy
```
WHY: If the copy fails, the next run starts after the missing rows, and they are lost.
RIGHT
```text
Lookup -> Copy -> MERGE -> update watermark (on success only)
```
### Silent fallback to DirectQuery
```sql
CREATE VIEW dbo.v_sales AS SELECT ...;  -- used in a Direct Lake model
```
WHY: In Direct Lake on SQL endpoints, a view cannot be read from Delta files directly, so queries fall back and slow down with no error.
RIGHT
```text
Store the result as a Delta table, and set the model to DirectLakeOnly
while testing so a fallback shows up as an error.
```
### Integer division in T-SQL
```sql
SELECT paid_orders / total_orders AS paid_rate FROM t;
```
WHY: Two integers give an integer, so a 75% rate shows as 0. The same query works in Spark, which hides the bug when you move code.
RIGHT
```sql
SELECT paid_orders * 1.0 / NULLIF(total_orders, 0) AS paid_rate FROM t;
```
### Everything on one capacity
```text
Development notebooks and executive reports share one F64.
```
WHY: A heavy notebook can use up the capacity and slow every report on it.
RIGHT
```text
Put production and development on separate capacities,
and watch the Capacity Metrics app.
```
## QA
Q: What is OneLake?
The single data lake for a Fabric tenant. Every item stores its data there, mostly as Delta, so engines share one copy. It works with ADLS Gen2 tools and APIs.
Q: Lakehouse or warehouse?
Ask who writes and how. Spark, files and mixed structures: lakehouse. T-SQL teams, stored procedures and multi-table transactions: warehouse. Using both is common: lakehouse for bronze and silver, warehouse for gold.
Q: Shortcut or mirroring?
A shortcut points to existing files with no copy. Mirroring copies a database into OneLake and keeps it up to date. Use a shortcut for lake data and mirroring for operational databases.
Q: What is Direct Lake?
A semantic model mode that loads columns from Delta tables in OneLake into memory when needed. It gives near Import speed without copying data in a refresh. The SQL endpoint version can fall back to DirectQuery. The OneLake version cannot.
Q: How do you build an incremental load in Fabric?
Read the last watermark, copy only rows changed since then up to a fixed upper limit, `MERGE` on the key, and save the new watermark only on success. The upper limit stops you missing rows that arrive during the copy. Use a metadata table to run it for many sources.
Q: What is V-Order?
A way of writing Parquet so that Power BI and SQL read it faster. Other engines can still read the files. It costs extra write time, so use it where reads matter most.
Q: How does capacity work, and what is throttling?
All workloads use capacity units from one capacity. Short peaks can burst above the limit and are smoothed over time. If the debt grows too large, Fabric delays interactive work and later rejects requests. Respond by tuning the top consumers, moving schedules or scaling.
Q: How do you move work from development to production?
Connect the dev workspace to Git, review with pull requests, then use deployment pipelines or a CI/CD tool to promote to test and production. Keep connections and IDs as parameters.
Q: Fabric or Databricks?
Fabric suits teams that live in Power BI and Microsoft 365 and want one SaaS product. Databricks suits heavy engineering and machine learning, needs finer control and runs on several clouds. Both use Delta, so they can share data through shortcuts.
Q: How do you secure data in Fabric?
Give workspace roles only to people who build. Share items with readers. Add row, column and object-level security where needed. Remember that a rule set in the SQL endpoint does not protect someone who can read the files through Spark.
Q: A pipeline fails at 3 am. What should already be in place?
An alert on failure with the run ID, retries on activities that can fail briefly, idempotent steps so you can rerun safely, and a log table with row counts and times.
## QUIZ
? Can you `INSERT` through a lakehouse SQL analytics endpoint?
- Yes
+ No, table data is read only there
- Only as Admin
- Only on F64 or larger
> Write with Spark or a pipeline, or use a warehouse.
? You want to use S3 data in Fabric without copying it. What do you create?
- A mirror
+ A shortcut
- A Copy job
- An Eventstream
> A shortcut is a pointer to the data.
? What format do lakehouse tables use?
- CSV
- Iceberg only
+ Delta (Parquet plus a log)
- A private format
> That is why Spark, SQL and Power BI can share them.
? Which Direct Lake type can fall back to DirectQuery?
+ Direct Lake on SQL endpoints
- Direct Lake on OneLake
- Both
- Neither
> On OneLake it runs in Direct Lake only.
? You need a transaction across several tables. What do you choose?
- Lakehouse
+ Warehouse
- Dataflow Gen2
- Eventstream
> Delta in a lakehouse is atomic for one table at a time.
? When should you save the new watermark?
- Before the copy
- During the copy
+ After the load succeeds
- Once a month
> A failed run can then restart from the same point.
? What does smoothing do?
- Deletes old files
+ Spreads the cost of a peak over time
- Compresses columns
- Balances skewed partitions
> Together with bursting, it lets short peaks pass without throttling.
? Which tool suits an analyst who knows Power Query?
- Notebook
+ Dataflow Gen2
- Spark job definition
- Eventhouse
> It is the low-code option.
? How are primary keys declared in a Fabric warehouse?
- They are fully enforced
+ With `NOT ENFORCED`
- They are not allowed
- Only on dimensions
> You must keep keys unique yourself.
