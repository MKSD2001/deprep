# Snowflake | Platforms | Warehouses, micro-partitions, loading, streams and tasks, dynamic tables and cost control.
## LESSONS
### Three layers
| Layer | Job |
|---|---|
| Storage | Compressed, columnar micro-partitions in cloud storage |
| Compute | Virtual warehouses: independent clusters that run queries |
| Cloud services | Login, metadata, optimizer, security, transactions |

Storage and compute are **separate**. Many warehouses can read the same table without slowing each other down. That is the main point to make in an interview.
### Warehouses: size up or scale out
- **Scale up** (S to M to L) when one query is slow or spills to disk. Each size doubles the credits per hour.
- **Scale out** (multi-cluster) when many users queue. It adds clusters of the same size. It needs Enterprise edition or higher.
- You pay per second while it runs, with a 60 second minimum each time it starts.

```sql A sensible starting point
CREATE WAREHOUSE transform_wh
  WAREHOUSE_SIZE = 'SMALL'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE;
```
Snowflake now has **Gen2** standard warehouses, and **Adaptive** warehouses that remove manual sizing. Availability depends on region and edition, so check the docs for your account.
### Micro-partitions and pruning
Snowflake splits tables into micro-partitions of 50 to 500 MB of uncompressed data, and stores the min and max of each column. A filter lets it skip partitions that cannot match. That is **pruning**.

- Data loaded in date order prunes well on date with no extra work.
- A **clustering key** helps on very large tables (think terabytes) when filters do not match load order. Reclustering costs credits.
- In the query profile, compare **partitions scanned** with **partitions total**.

```sql
ALTER TABLE sales CLUSTER BY (sale_date, region);
SELECT SYSTEM$CLUSTERING_INFORMATION('sales', '(sale_date, region)');
```
### The caches
| Cache | Where | Helps when |
|---|---|---|
| Result cache | Cloud services | Same query, unchanged data, within 24 hours. No warehouse needed |
| Warehouse cache | Local disk of the warehouse | Similar data is read again. Lost when it suspends |
| Metadata | Cloud services | `COUNT(*)`, `MIN`, `MAX` on a whole table |

Functions such as `CURRENT_TIMESTAMP()` stop the result cache from being used. Turn it off when you test speed: `ALTER SESSION SET USE_CACHED_RESULT = FALSE`.
### Loading data
```sql Stage, format, copy
CREATE FILE FORMAT json_ff TYPE = JSON STRIP_OUTER_ARRAY = TRUE;

CREATE STAGE raw_stage
  URL = 'azure://myaccount.blob.core.windows.net/landing'
  STORAGE_INTEGRATION = az_int
  FILE_FORMAT = json_ff;

COPY INTO raw.orders (payload, file_name, loaded_at)
FROM (SELECT $1, METADATA$FILENAME, CURRENT_TIMESTAMP() FROM @raw_stage/orders/)
ON_ERROR = 'ABORT_STATEMENT';
```
- `COPY INTO` remembers loaded files for 64 days, so re-running it does not load them twice.
- **Snowpipe** loads files within minutes of arrival. **Snowpipe Streaming** loads rows with no files.
- Aim for compressed files of about 100 to 250 MB, so nodes can work in parallel.

### Semi-structured data
Store JSON in a `VARIANT` column. Read it with a colon path and a cast. Use `FLATTEN` to turn an array into rows.
```sql
SELECT
  payload:id::NUMBER            AS order_id,
  payload:customer.name::STRING AS customer,
  f.value:sku::STRING           AS sku,
  f.value:qty::NUMBER           AS qty
FROM raw.orders,
LATERAL FLATTEN(input => payload:items, OUTER => TRUE) f;
```
`OUTER => TRUE` keeps orders with an empty array. JSON keys are case sensitive.
### Streams, tasks and dynamic tables
A **stream** shows what changed in a table since you last read it. A **task** runs SQL on a schedule or when a stream has data.
```sql Stream and task
CREATE STREAM orders_stream ON TABLE raw.orders;

CREATE TASK load_orders
  WAREHOUSE = transform_wh
  SCHEDULE = '5 MINUTE'
  WHEN SYSTEM$STREAM_HAS_DATA('ORDERS_STREAM')
AS
  MERGE INTO silver.orders t
  USING orders_stream s ON t.order_id = s.payload:id::NUMBER
  WHEN NOT MATCHED THEN INSERT (order_id) VALUES (s.payload:id::NUMBER);

ALTER TASK load_orders RESUME;   -- tasks start suspended
```
A **dynamic table** is the declarative option. You write the query and how fresh it must be.
```sql Dynamic table
CREATE DYNAMIC TABLE gold.revenue
  TARGET_LAG = '15 minutes'
  WAREHOUSE = transform_wh
AS
SELECT customer_id, SUM(amount) AS revenue
FROM silver.orders GROUP BY customer_id;
```
Choose dynamic tables for pure transformations. Choose streams and tasks when you need procedures or exact control.
### Time Travel, clones and access
- **Time Travel**: query or restore old data. 1 day by default, up to 90 days on Enterprise.
- **Fail-safe**: 7 more days for permanent tables, and only Snowflake support can recover from it.
- **Zero-copy clone**: an instant copy that shares storage until one side changes. Ideal for test environments.
- **Transient** tables have no Fail-safe and at most 1 day of Time Travel. Use them for staging data you can rebuild.

```sql
SELECT * FROM orders AT(OFFSET => -3600);        -- one hour ago
UNDROP TABLE orders;
CREATE DATABASE dev CLONE prod;
```
Access is role based: grant privileges to roles, and roles to users or other roles. Avoid daily work as `ACCOUNTADMIN`.
## CHEAT
### Query helpers
Filter on a window :: `QUALIFY ROW_NUMBER() OVER (...) = 1`
Drop columns from `*` :: `SELECT * EXCLUDE (a, b)`
Value at the max :: `MAX_BY(city, updated_at)`
Safe cast :: `TRY_TO_NUMBER(x)`, `TRY_CAST(x AS INT)`
Array to rows :: `LATERAL FLATTEN(input => col)`
Rows to list :: `LISTAGG(x, ',') WITHIN GROUP (ORDER BY x)`
Nearest earlier match :: `ASOF JOIN ... MATCH_CONDITION (...)`
### Diagnose
Slow query :: Query profile: partitions scanned, spill, exploding join
Spilling to remote disk :: Use a bigger warehouse or process less data
Queueing :: Scale out or separate workloads
Credits used :: `SNOWFLAKE.ACCOUNT_USAGE.WAREHOUSE_METERING_HISTORY`
Load history :: `INFORMATION_SCHEMA.COPY_HISTORY`
### Table types
Permanent :: Time Travel up to 90 days, plus Fail-safe
Transient :: Up to 1 day, no Fail-safe
Temporary :: This session only
External / Iceberg :: Data stays in your cloud storage
### Cost
Idle time :: `AUTO_SUSPEND = 60`
Budget limit :: Resource monitor
Separate loads from BI :: One warehouse per workload
## TRAPS
### A bigger warehouse for a queue
```sql
ALTER WAREHOUSE bi_wh SET WAREHOUSE_SIZE = 'XLARGE';  -- users are waiting
```
WHY: Size mainly helps heavy queries. A queue is a concurrency problem.
RIGHT
```sql
ALTER WAREHOUSE bi_wh SET MIN_CLUSTER_COUNT = 1 MAX_CLUSTER_COUNT = 4;
```
### Trusting PRIMARY KEY
```sql
CREATE TABLE dim (id INT PRIMARY KEY);
INSERT INTO dim VALUES (1), (1);   -- succeeds
```
WHY: On standard tables only `NOT NULL` and `CHECK` can be enforced. Primary, unique and foreign keys are information only. Hybrid tables do enforce keys.
RIGHT
```sql
-- MERGE on the key and test it
SELECT id FROM dim GROUP BY id HAVING COUNT(*) > 1;
```
### Reading a stream and expecting it to clear
```sql
SELECT * FROM orders_stream;   -- the rows are still there next time
```
WHY: A stream moves forward only when a DML statement uses it and the transaction commits.
RIGHT
```sql
INSERT INTO silver.orders_log SELECT * FROM orders_stream;
```
### Forgetting to resume a task
```sql
CREATE TASK t ... ;   -- and nothing ever runs
```
WHY: Tasks are created suspended.
RIGHT
```sql
ALTER TASK t RESUME;   -- in a task graph: children first, root last
```
### SELECT * on a wide table
```sql
SELECT * FROM events LIMIT 10;
```
WHY: Storage is columnar, so every column costs reading. `LIMIT` does not always stop the scan early, for example with `ORDER BY`.
RIGHT
```sql
SELECT event_id, event_ts FROM events
WHERE event_ts >= DATEADD(day, -1, CURRENT_TIMESTAMP()) LIMIT 10;
```
### Lowercase names in quotes
```sql
CREATE TABLE "orders" (id INT);
SELECT * FROM orders;      -- object does not exist
```
WHY: Names without quotes are stored in capitals. Quoted names keep their case and must be quoted forever.
RIGHT
```sql
CREATE TABLE orders (id INT);
```
## QA
Q: Describe Snowflake's architecture.
Three layers: columnar storage in the cloud, independent virtual warehouses for compute, and a services layer for metadata, optimization and security. Storage and compute scale separately, so loading and BI do not compete.
Q: When do you scale up, and when do you scale out?
Up for slow or spilling single queries. Out for many queries waiting at once. Check the profile for spill and the warehouse load chart for queueing before you change anything.
Q: What is a micro-partition?
An immutable, compressed, columnar unit of storage with min/max statistics for each column. The optimizer uses those to skip partitions that cannot match your filter.
Q: When should you add a clustering key?
When the table is very large, queries filter on the same columns, and the profile shows poor pruning. Start with the column people filter on most. Small tables get no benefit, and reclustering costs credits.
Q: A query is slow. What do you check?
Open the query profile and check, in order: partitions scanned vs total, spill to local or remote disk, joins that output far more rows than they take in, and queue time. Then fix the largest one.
Q: Streams and tasks, or dynamic tables?
Dynamic tables when the logic is a query and you can state a target lag. Snowflake manages refresh and order. Streams and tasks for procedural logic, external calls or custom merge rules.
Q: How does Time Travel differ from Fail-safe?
You use Time Travel yourself: query, clone or undrop within the retention period. Fail-safe is a 7-day last resort that only Snowflake support can use. Both add storage cost.
Q: How does zero-copy cloning work?
The clone copies metadata that points to the same micro-partitions. New storage is used only when one side changes. It gives you a full-size test environment in seconds.
Q: How do you load JSON whose structure changes?
Land it in a `VARIANT` column with the file name and load time. Extract typed columns in the next layer. New fields arrive safely and you add them when needed. `COPY` also supports schema evolution if you want columns directly.
Q: How would you reduce Snowflake cost?
- Suspend after 60 seconds.
- Separate workloads, then size each one.
- Find the most expensive repeated queries and fix pruning or fan-out.
- Load incrementally.
- Use transient tables for staging.
- Set resource monitors.
Q: How do you share data without copying?
Secure Data Sharing gives another account read access to live data, with no copy. The consumer pays for their own compute. Use secure views to limit the rows and columns.
Q: How do you hide sensitive columns?
Use masking policies on columns and row access policies on tables, linked to roles. Tag sensitive columns and attach policies to the tag so new columns are covered.
## QUIZ
? Users wait in a queue but each query is quick. What do you change?
- A larger warehouse size
+ More clusters
- A clustering key
- The result cache
> Queueing is about concurrency.
? What does Snowflake store for each micro-partition that makes pruning work?
- A B-tree index
+ Min and max values per column
- A bitmap of rows
- A hash of the file name
> A filter outside that range lets the partition be skipped.
? When does a stream's offset move forward?
- When you `SELECT` from it
- Every minute
+ When DML uses it and commits
- When the warehouse suspends
> So a failed load does not lose changes.
? What is the shortest charge when a warehouse starts?
- 1 second
+ 60 seconds
- 5 minutes
- 1 hour
> After the first minute it is billed per second.
? What does a zero-copy clone cost in storage at first?
- The full size again
- Half the size
+ Almost nothing
- One day of Time Travel
> It shares micro-partitions until data changes.
? Which turns a JSON array into rows?
- `PIVOT`
- `LISTAGG`
+ `LATERAL FLATTEN`
- `PARSE_JSON`
> `PARSE_JSON` only turns text into a `VARIANT`.
? You run the same `COPY INTO` twice on the same files. What happens the second time?
- All rows load again
+ The loaded files are skipped
- It fails
- The table is replaced
> Load history is kept for 64 days. `FORCE = TRUE` overrides it.
? What sets the freshness of a dynamic table?
- `SCHEDULE`
- `AUTO_SUSPEND`
+ `TARGET_LAG`
- `DATA_RETENTION_TIME_IN_DAYS`
> You state how stale it may be and Snowflake plans the refresh.
? Which is best for staging data you can rebuild?
- Permanent table
+ Transient table
- Hybrid table
- Secure view
> There is no Fail-safe storage to pay for.
