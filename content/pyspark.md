# PySpark | Code | DataFrames, shuffles, skew, joins and streaming: how Spark thinks, and how to explain it.
## LESSONS
### How Spark runs your code
- The **driver** plans the work. **Executors** run it on partitions of the data.
- **Transformations** (`select`, `filter`, `join`) are lazy. Nothing runs until an **action** (`write`, `count`, `collect`).
- One action starts one or more **jobs**. A job splits into **stages** at each shuffle. A stage runs one **task** per partition.

| Narrow (no shuffle) | Wide (shuffle) |
|---|---|
| `select`, `filter`, `withColumn` | `groupBy`, `join`, `distinct` |
| `union`, `coalesce` | `orderBy`, `repartition`, windows |

A shuffle moves rows over the network so equal keys meet. It is usually the most expensive part of a job.
### DataFrame moves you need every day
```python Read, clean, enrich, write
from pyspark.sql import functions as F

orders = spark.read.table("bronze.orders")

clean = (
    orders
    .filter(F.col("order_id").isNotNull())
    .withColumn("order_date", F.to_date("order_ts"))
    .withColumn("amount", F.col("amount").cast("decimal(12,2)"))
    .withColumn("size", F.when(F.col("amount") >= 100, "big").otherwise("small"))
)

daily = clean.groupBy("order_date").agg(
    F.sum("amount").alias("revenue"),
    F.countDistinct("customer_id").alias("customers"),
)

daily.write.mode("overwrite").saveAsTable("gold.daily_revenue")
```
Give a schema when you read JSON or CSV. `inferSchema` reads the data an extra time and may guess wrong.
### Window functions and dedupe
```python Latest row per key
from pyspark.sql import Window, functions as F

w = Window.partitionBy("customer_id").orderBy(F.col("updated_at").desc(), F.col("ingest_id").desc())

latest = (
    updates
    .withColumn("rn", F.row_number().over(w))
    .filter("rn = 1")
    .drop("rn")
)
```
`dropDuplicates(["customer_id"])` keeps **any** row per key. Use the window when you need the latest one.
### Joins and broadcast
| Strategy | When | Cost |
|---|---|---|
| Broadcast hash join | One side is small | No shuffle of the big side |
| Sort merge join | Both sides are large | Shuffle and sort both |
| Shuffled hash join | One side is clearly smaller, but not small | Shuffle both |

```python Force a broadcast
from pyspark.sql.functions import broadcast

sales.join(broadcast(stores), "store_id", "left")
```
- Spark broadcasts on its own below `spark.sql.autoBroadcastJoinThreshold` (10 MB by default in open source Spark).
- Broadcasting a large table can run the driver or executors out of memory.
- Use `left_semi` and `left_anti` for exists and not exists.

### Partitions, repartition and coalesce
- `repartition(n)` does a full shuffle and gives even partitions. It can go up or down.
- `coalesce(n)` merges partitions without a full shuffle. It only goes down, and sizes can be uneven.
- `spark.sql.shuffle.partitions` sets the partitions after a shuffle: 200 by default. With **AQE** on, Spark merges small ones at run time.
- Aim for roughly 100 to 200 MB of data per partition.

`partitionBy` on write makes folders. Choose a column with few values, such as a date. A column like `customer_id` creates huge numbers of small files.
### Skew: one slow task
**Signs:** 199 tasks finish in seconds and one runs for an hour. In the Spark UI, the maximum task time is far above the median.

Try these in order:

- Filter out junk keys such as NULL or `-1` before the join.
- Broadcast the small side, so no shuffle is needed.
- Let AQE split skewed partitions: `spark.sql.adaptive.skewJoin.enabled`.
- **Salt** the key: add a random number on the big side and copy the small side once per salt.

```python Salting
N = 16
big = big.withColumn("salt", (F.rand() * N).cast("int"))
small = small.crossJoin(spark.range(N).select(F.col("id").cast("int").alias("salt")))
joined = big.join(small, ["key", "salt"])
```
### Caching, UDFs and memory
- `cache()` helps when you reuse the same result several times. It is lazy, so the first action fills it. Call `unpersist()` after.
- Prefer built-in functions. A Python **UDF** sends rows to a Python process and the optimizer cannot see inside it. If you need Python, use a pandas UDF, which works in batches.
- `collect()` brings everything to the driver. Use `take(n)`, `show()` or a write instead.
- **Spill** means a task ran out of memory and used disk. Use more partitions, fewer columns or bigger executors.

### Structured Streaming
```python Files in, Delta out
stream = (
    spark.readStream.table("bronze.events")
    .withWatermark("event_ts", "10 minutes")
    .groupBy(F.window("event_ts", "5 minutes"), "event_type")
    .count()
)

(stream.writeStream
    .option("checkpointLocation", "/chk/event_counts")
    .outputMode("append")
    .trigger(availableNow=True)
    .toTable("silver.event_counts"))
```
- The **checkpoint** stores progress. Give each stream its own, and do not delete it unless you want to start again.
- The **watermark** says how late data may arrive before Spark drops its state.
- `availableNow` processes everything waiting and then stops. That gives batch cost with streaming bookkeeping.
- `foreachBatch` lets you run a `MERGE` for each micro-batch. Make it idempotent, because a batch can be retried.
## CHEAT
### DataFrame
Pick and rename :: `df.select("a", F.col("b").alias("c"))`
Add or change a column :: `df.withColumn("x", expr)`
Filter :: `df.filter((F.col("a") > 1) & (F.col("b") == "y"))`
If / else :: `F.when(cond, a).otherwise(b)`
Fill NULLs :: `df.fillna({"qty": 0})`, `F.coalesce("a", "b")`
Array to rows :: `F.explode("items")`, or `explode_outer` to keep empty ones
Parse JSON text :: `F.from_json("raw", schema)`
Union by name :: `a.unionByName(b, allowMissingColumns=True)`
### Performance
See the plan :: `df.explain("formatted")`
Avoid a shuffle :: Broadcast the small side
Even out partitions :: `repartition(n, "key")`
Fewer output files :: `coalesce(n)`
Reuse a result :: `cache()`, later `unpersist()`
### Read the plan
`Exchange` :: A shuffle
`BroadcastHashJoin` :: No shuffle of the big side
`SortMergeJoin` :: Both sides shuffled and sorted
`PushedFilters` :: Filter reached the file reader
`BatchEvalPython` :: A row-by-row Python UDF
### Write modes
`append` :: Adds rows. Re-running gives duplicates
`overwrite` :: Replaces the table
`replaceWhere` (Delta) :: Replaces only the matching slice
`MERGE` (Delta) :: Upserts on a key
## TRAPS
### and / or in place of & / |
```python
df.filter(F.col("a") > 1 and F.col("b") == 2)
```
WHY: Python's `and` needs a plain true or false, and a Spark column is an expression. This raises an error. With `&`, forgetting the brackets breaks it too, because `&` binds before `>`.
RIGHT
```python
df.filter((F.col("a") > 1) & (F.col("b") == 2))
```
### collect() on a large table
```python
rows = df.collect()
for r in rows: ...
```
WHY: Every row goes to the driver, which runs out of memory. The loop also uses one machine and leaves the cluster idle.
RIGHT
```python
df.write.mode("overwrite").saveAsTable("out")   # keep the work on executors
df.show(20)                                     # just to look
```
### count() used for checking progress
```python
df = heavy_transform(raw)
print(df.count())
df.write.saveAsTable("out")
```
WHY: Each action runs the whole plan again, so the heavy work happens twice.
RIGHT
```python
df = heavy_transform(raw)
df.write.saveAsTable("out")
print(spark.table("out").count())
```
### withColumn in a long loop
```python
for c in cols:
    df = df.withColumn(c, F.trim(c))
```
WHY: Each call adds another step to the plan. With hundreds of columns, planning gets very slow.
RIGHT
```python
df = df.select([F.trim(c).alias(c) if c in cols else F.col(c) for c in df.columns])
```
### union matches by position
```python
a.union(b)    # columns in a different order
```
WHY: `union` ignores names. If the order differs, values land in the wrong column and no error is raised when the types fit.
RIGHT
```python
a.unionByName(b)
```
### coalesce(1) to get one file
```python
big_df.coalesce(1).write.parquet(path)
```
WHY: One task writes everything, and the merge can pull earlier steps in the same stage down to one task.
RIGHT
```python
big_df.repartition(8).write.parquet(path)   # a few well-sized files
```
## QA
Q: What happens when you run a Spark action?
The driver turns your code into a logical plan. Catalyst optimizes it and picks a physical plan. Spark splits that into stages at shuffle boundaries and sends one task per partition to the executors. With AQE, the plan can change between stages.
Q: Why is lazy evaluation useful?
Spark sees the full chain before it runs, so it can push filters down, drop unused columns and combine steps. The downside is that errors show up late and each action repeats work that was not cached.
Q: What is a shuffle and how do you reduce it?
It moves rows between executors so equal keys are together. Reduce it by broadcasting small tables, filtering and selecting early, aggregating before joins, and avoiding extra `distinct` and `orderBy`.
Q: repartition or coalesce?
`repartition` does a full shuffle and gives even partitions, up or down. `coalesce` only reduces, avoids a full shuffle and may leave uneven sizes. Use `coalesce` to write fewer files after a filter.
Q: A job that took 10 minutes now takes 2 hours. What do you do?
- Compare input size and row counts with a good run.
- Open the Spark UI and find the longest stage.
- One slow task means skew. All tasks slow means more data, small files or a bad plan.
- Check spill, and check whether a broadcast join became a sort merge join.
- Look for recent code or cluster changes.
Q: What is AQE?
Adaptive Query Execution. It uses real sizes measured after each shuffle to merge small partitions, switch to a broadcast join and split skewed partitions. It is on by default since Spark 3.2.
Q: Why are Python UDFs slow?
Rows are sent to a Python process and back, and the optimizer treats the function as a black box, so it cannot push filters through it. Use built-ins first, then pandas UDFs.
Q: What is the small files problem?
Many tiny files cost more to list and open than to read. It comes from frequent small writes or too many partition folders. Fix it with compaction (`OPTIMIZE` on Delta), optimized writes and sensible partitioning.
Q: What is the difference between cache and checkpoint?
`cache` keeps the data on the executors and keeps its lineage, so lost parts can be recomputed. `checkpoint` writes to reliable storage and cuts the lineage, which helps long iterative jobs. A streaming checkpoint is different again: it stores progress and state.
Q: How do you get exactly-once results in streaming?
Use a replayable source, a checkpoint and an idempotent or transactional sink. Delta gives this for a normal streaming write. In `foreachBatch`, you must make it idempotent, for example with a `MERGE` on a key.
Q: Client mode or cluster mode?
In client mode, the driver runs where you submitted the job. In cluster mode, it runs inside the cluster, so the job survives if your machine disconnects. Production uses cluster mode.
## QUIZ
? Which one is an action?
- `filter`
- `withColumn`
+ `count`
- `join`
> It needs a result, so Spark has to run the plan.
? Which one causes a shuffle?
- `select`
- `filter`
+ `groupBy().agg()`
- `withColumn`
> Equal keys must reach the same partition.
? 199 tasks end in 5 seconds and one takes 40 minutes. What is it?
- Small files
+ Data skew
- Too few executors
- A missing cache
> One key holds most of the rows.
? What is the best join for a 2 TB fact and a 5 MB dimension?
+ Broadcast hash join
- Sort merge join
- Cross join
- Salted join
> Copy the small table to each executor and leave the big one in place.
? What does `coalesce(4)` do on 100 partitions?
- Full shuffle to 4 even partitions
+ Merges to 4 partitions without a full shuffle
- Keeps 100 partitions
- Fills NULL values
> `F.coalesce` is a different function that fills NULLs.
? Which column is the best choice for `partitionBy` on write?
- `customer_id`
- `order_ts` to the second
+ `order_date`
- `email`
> Few distinct values, and people filter by it.
? What is a watermark for?
- Encrypting the stream
- Setting the trigger interval
+ Limiting how late data may be, so old state can be dropped
- Counting rows
> Without one, state for a windowed aggregation grows forever.
? What does `Exchange` mean in a plan?
- A cached read
- A Python UDF
+ A shuffle
- A file write
> It is the first word to look for when tuning.
? Why prefer `unionByName` to `union`?
- It removes duplicates
+ It matches columns by name, not position
- It avoids a shuffle
- It sorts the result
> `union` can put values in the wrong columns without an error.
