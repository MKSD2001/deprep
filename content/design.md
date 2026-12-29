# Modelling and design | Design | Star schemas, slowly changing dimensions, reliable pipelines and the system design round.
## LESSONS
### Star schema and grain
A **fact** table records events and their numbers. A **dimension** describes the who, what, where and when. Facts join to dimensions with one step.

Design in four steps (Kimball):

- Pick the business process: "a customer places an order".
- State the grain: "one row per order line".
- Choose the dimensions: date, customer, product, store.
- Choose the facts: quantity, amount, discount.

| Fact type | One row per | Example |
|---|---|---|
| Transaction | Event | Order line |
| Periodic snapshot | Period and entity | Account balance per day |
| Accumulating snapshot | Process, updated at each step | Order: placed, shipped, delivered |
| Factless | Something that happened, no number | Student attended class |

### Additive or not
- **Additive**: sum across anything. Example: amount.
- **Semi-additive**: do not sum over time. Example: account balance.
- **Non-additive**: never sum. Example: a ratio or a unit price. Store the parts and divide at query time.

### Slowly changing dimensions
| Type | What happens | Use when |
|---|---|---|
| 0 | Never changes | Date of birth |
| 1 | Overwrite | Corrections, history not needed |
| 2 | New row with dates | History matters |
| 3 | Extra "previous" column | Only the last change matters |

Type 2 needs a **surrogate key**, because the business key repeats across versions. The fact stores the surrogate key that was valid when the event happened.
```sql Look up the right version
SELECT f.order_id, d.customer_key
FROM stg_orders f
LEFT JOIN dim_customer d
  ON d.customer_id = f.customer_id
 AND f.order_ts >= d.valid_from
 AND (f.order_ts < d.valid_to OR d.valid_to IS NULL);
```
If the dimension row has not arrived yet, point to an "unknown" row such as key -1 and fix it later. Do not drop the fact.
### Batch, streaming and CDC
| Approach | Delay | Good for |
|---|---|---|
| Batch | Hours | Finance, daily reports |
| Micro-batch | Minutes | Operational dashboards |
| Streaming | Seconds | Fraud, alerts |

Ask what decision needs fresh data. "Real time" often means every 15 minutes, which is much cheaper.

**CDC** (change data capture) reads inserts, updates and deletes, best from the database log. A watermark column is simpler, but it misses deletes and any row whose `updated_at` was not set.
### Pipelines you can trust
- **Idempotent**: running twice gives the same result. Overwrite a slice or `MERGE` on a key.
- **Replayable**: keep the raw data, so you can rebuild.
- **Observable**: log row counts, duration and freshness, and alert on them.
- **Tested**: check keys, NULLs, ranges and totals against the source.
- **Backfillable**: take the date as a parameter. Never use "today" inside the logic.

```python Parameter, not today()
def run(day: str):
    df = read_source(day)
    write_partition(transform(df), day)   # replaces that day only
```
### The system design round
Use the same order every time, and talk while you draw.

- **Clarify (5 min):** who uses it, how fresh, how much data, how long to keep it, what is sensitive.
- **Estimate:** 10 million events a day × 1 KB is about 10 GB a day, or 3.6 TB a year before compression.
- **Draw the flow:** sources → ingest → raw → clean → model → serve.
- **Go deep on one part:** keys, partitions, late data, deduplication.
- **Failure:** what happens when each box fails? How do you replay?
- **Quality, security and cost:** tests, access, monitoring.
- **Trade-offs:** say what you did not choose, and why.

### Tell your project story
Use **STAR**: situation, task, action, result. Prepare three stories: a pipeline you built, a failure you fixed, and a disagreement you handled.

- Give numbers: rows, minutes saved, cost, users.
- Say "I" for what you did and "we" for what the team did.
- For a failure, say what you changed so that it could not happen again.

## CHEAT
### Words to know
Grain :: What one row means
Surrogate key :: A key made by the warehouse, not the source
Conformed dimension :: Shared by several facts with the same meaning
Degenerate dimension :: An ID kept in the fact, such as order number
Junk dimension :: Small flags grouped together
Bridge table :: Handles many-to-many
Role-playing dimension :: One table used several times: order date, ship date
### Choose
Star or snowflake schema :: Star: fewer joins, easier to use
One wide table :: Fast for one use case, hard to reuse
Data Vault :: Many sources and strong audit needs
Normalised (3NF) :: Applications that write a lot
### File formats
Parquet :: Columnar, compressed, for analytics
Avro :: Row based with a schema, for streaming messages
JSON / CSV :: For exchange, not for storage at scale
Delta / Iceberg / Hudi :: Table formats on top of files: ACID and time travel
### Delivery guarantees
At most once :: May lose, never repeats
At least once :: Never loses, may repeat. Dedupe on a key
Exactly once :: At least once plus an idempotent write
### Quick sizes
1 million rows × 1 KB :: About 1 GB
1 day :: 86,400 seconds
10 million events a day :: About 116 a second on average. Plan for peaks
## TRAPS
### Mixed grain in one fact
```text
fct_sales holds order lines AND a row with the order total.
```
WHY: Any `SUM` counts the total twice.
RIGHT
```text
One grain per fact table. Put order-level values in their own fact,
or allocate them to the lines.
```
### Joining facts to facts
```sql
SELECT SUM(s.amount), SUM(r.amount)
FROM fct_sales s JOIN fct_returns r ON s.customer_id = r.customer_id;
```
WHY: Many sales match many returns per customer, so both sums grow.
RIGHT
```sql
WITH s AS (SELECT customer_id, SUM(amount) AS sales FROM fct_sales GROUP BY customer_id),
     r AS (SELECT customer_id, SUM(amount) AS returned FROM fct_returns GROUP BY customer_id)
SELECT * FROM s FULL JOIN r ON r.customer_id = s.customer_id;
```
### Summing a balance over time
```sql
SELECT account_id, SUM(balance) FROM daily_balance GROUP BY account_id;
```
WHY: A balance is semi-additive. Thirty days of 100 is not 3,000.
RIGHT
```sql
SELECT account_id, AVG(balance) FROM daily_balance GROUP BY account_id;
-- or take the last day of the period
```
### Using today inside the job
```sql
DELETE FROM t WHERE day = CURRENT_DATE;   -- in a scheduled job
```
WHY: A rerun tomorrow works on the wrong day, and you cannot backfill.
RIGHT
```sql
DELETE FROM t WHERE day = :run_date;
```
### Joining facts to type 2 on the business key
```sql
JOIN dim_customer d ON d.customer_id = f.customer_id
```
WHY: Each customer has several versions, so facts multiply.
RIGHT
```sql
JOIN dim_customer d ON d.customer_key = f.customer_key
```
### Starting the design with tools
```text
"I would use Kafka, Spark and Snowflake."
```
WHY: You have not asked about volume, freshness or users yet. Interviewers mark this down.
RIGHT
```text
"Who uses this, how fresh must it be, and how much data arrives each day?"
```
## QA
Q: Star schema or snowflake schema?
A star keeps each dimension in one table, so queries need fewer joins and are easier to read. A snowflake schema splits dimensions into more tables and saves a little storage. For analytics, choose a star unless a dimension is huge or shared in parts.
Q: What is a surrogate key and why use one?
A key made in the warehouse with no business meaning. It separates versions in SCD type 2, protects you from source key changes, and lets you combine several sources.
Q: How do you handle late-arriving facts and dimensions?
Late fact: look up the dimension version valid at the event time and reprocess that day. Late dimension: load the fact with an "unknown" or placeholder key, then update it when the dimension arrives.
Q: What does idempotent mean? Give an example.
Running it again does not change the result. Deleting and reloading one day is idempotent. A plain `INSERT` is not.
Q: ETL or ELT?
ETL transforms before loading. ELT loads raw data first and transforms inside the warehouse. ELT is common now because warehouse compute scales and raw data stays available. ETL still fits when sensitive data must be removed before it lands.
Q: How do you ensure data quality?
Test at each layer: schema and freshness at the start, keys and NULLs in the middle, business rules and reconciliation at the end. Decide which failures stop the pipeline and which only warn. Give each table an owner.
Q: Design a pipeline for clickstream data.
Clarify volume and freshness. Send events to a queue such as Kafka, land them raw, and dedupe on event ID in silver. Sessionize with a 30-minute gap. Build a session fact and daily aggregates in gold. Cover late events with a watermark, and replay from raw if logic changes.
Q: How would you migrate a legacy warehouse?
List the reports and find what is really used. Move one business area at a time, starting with one that is valuable and low risk. Run old and new side by side and reconcile totals. Switch users over, then retire the old one.
Q: A key dashboard shows wrong numbers. What do you do?
- Tell users early that you are looking at it.
- Find when it started and what changed.
- Trace one wrong figure back layer by layer.
- Fix, backfill and confirm.
- Add a test so the same fault is caught next time.
Q: How do you choose a partition column?
Choose what most queries filter on, with few enough values to give large files. Date is the usual answer. For mixed filters or many values, use clustering.
Q: How do you handle personal data and deletion requests?
Collect only what you need. Keep identifiers in few tables, mask them for most users, and use a stable pseudonymous key elsewhere. Make deletion a repeatable job, and include old versions, backups and copies, since time travel can keep deleted data for a while.
## QUIZ
? What do you decide first when designing a fact table?
- The indexes
+ The grain
- The colours of the report
- The file format
> Every later choice depends on what one row means.
? A customer moves city and you must report old orders by the old city. Which SCD type?
- Type 0
- Type 1
+ Type 2
- Type 3
> Type 2 keeps a row per version.
? Which measure is semi-additive?
- Order amount
- Quantity sold
+ Bank balance
- Number of clicks
> You can add balances across accounts, but not across days.
? Which load is idempotent?
- `INSERT INTO t SELECT ...`
+ Replace one day's partition with that day's data
- Append with the current timestamp
- `UPDATE t SET n = n + 1`
> Repeating it gives the same table.
? What does a watermark column on `updated_at` miss?
- New rows
- Updated rows
+ Deleted rows
- Rows with large values
> A deleted row is no longer there to be read. Use log-based CDC.
? How do you get exactly-once results from at-least-once delivery?
- Send faster
+ Dedupe or merge on a unique key
- Use more partitions
- Turn off retries
> Repeats are harmless when the write is idempotent.
? What is a conformed dimension?
- One with no NULLs
+ One shared by several facts with the same meaning
- One stored as Parquet
- One with exactly two columns
> It lets you compare results across business processes.
? What is the best first step in a system design interview?
- Draw Kafka
- Choose a cloud
+ Ask about users, freshness and volume
- Write the SQL
> Requirements decide the design.
? Which format is columnar?
- CSV
- Avro
+ Parquet
- JSON
> Columnar storage lets a query read only the columns it needs.
