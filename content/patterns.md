# SQL patterns | SQL | The dozen query shapes behind most interview questions. Learn the shape, then swap the table names.
## LESSONS
### Keep the latest row per key
**You hear:** "latest record", "remove duplicates", "current status".

Number the rows inside each key, newest first, and keep number 1. Add a tie-breaker so the result is repeatable.
```sql run Works everywhere
WITH ranked AS (
  SELECT customer_id, city, updated_at,
         ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC, city) AS rn
  FROM customer_updates
)
SELECT customer_id, city, updated_at FROM ranked WHERE rn = 1;
```
```sql Snowflake and Databricks
SELECT * FROM customer_updates
QUALIFY ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC, city) = 1;
```
### Top N per group
**You hear:** "top 2 per department", "best product per country".

Pick the ranking function by asking how ties should count. `ROW_NUMBER` gives exactly N rows. `DENSE_RANK` gives the top N distinct values, with every tied row.
```sql run Top 2 salaries per department, with ties
WITH r AS (
  SELECT dept_id, name, salary,
         DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS dr
  FROM employees
  WHERE dept_id IS NOT NULL
)
SELECT dept_id, name, salary FROM r WHERE dr <= 2 ORDER BY dept_id, salary DESC;
```
### Gaps and islands: streaks
**You hear:** "consecutive days", "longest streak", "continuous period".

Number the rows by date, then subtract that number from the date. Consecutive dates give the **same** answer, and that value names the island. Remove duplicate dates first.
```sql run Login streaks
WITH d AS (
  SELECT DISTINCT user_id, login_date FROM logins
), g AS (
  SELECT user_id, login_date,
         date(login_date, '-' || ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date) || ' days') AS island
  FROM d
)
SELECT user_id, MIN(login_date) AS start_day, MAX(login_date) AS end_day, COUNT(*) AS days
FROM g
GROUP BY user_id, island
ORDER BY user_id, start_day;
```
```sql The island key in other engines
DATEADD(day, -ROW_NUMBER() OVER (...), login_date)   -- Snowflake, Fabric
date_sub(login_date, ROW_NUMBER() OVER (...))        -- Spark, Databricks
```
### Sessionization
**You hear:** "sessions with a 30 minute timeout".

Flag a row when it starts a new session, then take a running sum of the flags. That sum is the session number. The same flag-and-sum shape solves any "group rows until something changes" question.
```sql run 30-minute sessions
WITH f AS (
  SELECT user_id, event_ts, event_type,
         CASE WHEN LAG(event_ts) OVER w IS NULL
                OR (julianday(event_ts) - julianday(LAG(event_ts) OVER w)) * 1440 > 30
              THEN 1 ELSE 0 END AS is_new
  FROM events
  WINDOW w AS (PARTITION BY user_id ORDER BY event_ts)
), s AS (
  SELECT *, SUM(is_new) OVER (PARTITION BY user_id ORDER BY event_ts ROWS UNBOUNDED PRECEDING) AS session_no
  FROM f
)
SELECT user_id, session_no, MIN(event_ts) AS started, COUNT(*) AS events
FROM s GROUP BY user_id, session_no ORDER BY user_id, session_no;
```
### Running totals and moving averages
Always write the frame. `ROWS` counts physical rows. The default frame is `RANGE`, which treats tied rows as one.
```sql run Running total and 3-row average
SELECT order_id, order_date, amount,
       SUM(amount) OVER (ORDER BY order_date, order_id ROWS UNBOUNDED PRECEDING) AS running_total,
       ROUND(AVG(amount) OVER (ORDER BY order_date, order_id ROWS 2 PRECEDING), 1) AS avg_last_3
FROM orders WHERE status = 'paid';
```
`ROWS 6 PRECEDING` means 7 **rows**, not 7 days. If days can be missing, join to a calendar table first.
### Cohort retention
**You hear:** "of the customers who signed up in January, how many ordered in month 1, month 2?"

Find each customer's cohort month, work out the month offset of each activity, then count distinct customers.
```sql run Orders by signup cohort
WITH a AS (
  SELECT c.customer_id, substr(c.signup_date, 1, 7) AS cohort,
         (CAST(substr(o.order_date, 1, 4) AS INT) - CAST(substr(c.signup_date, 1, 4) AS INT)) * 12
         + CAST(substr(o.order_date, 6, 2) AS INT) - CAST(substr(c.signup_date, 6, 2) AS INT) AS month_no
  FROM customers c JOIN orders o ON o.customer_id = c.customer_id
  WHERE o.status = 'paid'
)
SELECT cohort,
       COUNT(DISTINCT CASE WHEN month_no = 0 THEN customer_id END) AS m0,
       COUNT(DISTINCT CASE WHEN month_no = 1 THEN customer_id END) AS m1,
       COUNT(DISTINCT CASE WHEN month_no = 2 THEN customer_id END) AS m2
FROM a GROUP BY cohort ORDER BY cohort;
```
### Pivot rows into columns
Conditional aggregation works everywhere. `PIVOT` exists in Snowflake, Databricks and Fabric, with different syntax in each.
```sql run Status across, country down
SELECT c.country,
       SUM(CASE WHEN o.status = 'paid' THEN o.amount ELSE 0 END) AS paid,
       SUM(CASE WHEN o.status = 'cancelled' THEN o.amount ELSE 0 END) AS cancelled,
       SUM(CASE WHEN o.status = 'refunded' THEN o.amount ELSE 0 END) AS refunded
FROM orders o JOIN customers c ON c.customer_id = o.customer_id
GROUP BY c.country;
```
### As-of join: the value valid at that time
**You hear:** "price at the time of the order", "exchange rate on that day".

Turn the change log into ranges with `LEAD`, then join on a half-open range: start included, end excluded.
```sql run Revenue at the price of the day
WITH p AS (
  SELECT product, price, valid_from,
         LEAD(valid_from) OVER (PARTITION BY product ORDER BY valid_from) AS valid_to
  FROM prices
)
SELECT o.order_id, i.product, i.qty, p.price, i.qty * p.price AS revenue
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
JOIN p ON p.product = i.product
      AND o.order_date >= p.valid_from
      AND (o.order_date < p.valid_to OR p.valid_to IS NULL);
```
Snowflake also has a native `ASOF JOIN`.
### Overlapping ranges
Two half-open ranges A and B overlap when **A starts before B ends, and B starts before A ends**. Learn that sentence and you never have to list the cases.
```sql Double bookings
SELECT a.booking_id, b.booking_id
FROM bookings a
JOIN bookings b
  ON a.room_id = b.room_id
 AND a.booking_id < b.booking_id      -- each pair once, never itself
 AND a.start_ts < b.end_ts
 AND b.start_ts < a.end_ts;
```
### Recursive hierarchy
**You hear:** "all reports under a manager", "bill of materials", "path to root".

The anchor gives the first level. The recursive part joins the next level to what was already found. It stops when no new rows appear, so guard against cycles.
```sql run Org chart with levels
WITH RECURSIVE org AS (
  SELECT emp_id, name, 1 AS lvl, name AS path
  FROM employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.emp_id, e.name, o.lvl + 1, o.path || ' > ' || e.name
  FROM employees e JOIN org o ON e.manager_id = o.emp_id
  WHERE o.lvl < 10
)
SELECT lvl, name, path FROM org ORDER BY path;
```
### SCD type 2 with MERGE
Keep history by closing the old row and inserting a new one. A single `MERGE` cannot update and insert for the same source row, so either use two statements or feed changed rows in twice.
```sql Two clear steps
-- 1. Close current rows whose attributes changed
MERGE INTO dim_customer d
USING stg_customer s
  ON d.customer_id = s.customer_id AND d.is_current = TRUE
WHEN MATCHED AND d.row_hash <> s.row_hash THEN
  UPDATE SET is_current = FALSE, valid_to = s.updated_at;

-- 2. Insert new customers and new versions
INSERT INTO dim_customer (customer_id, city, row_hash, valid_from, valid_to, is_current)
SELECT s.customer_id, s.city, s.row_hash, s.updated_at, NULL, TRUE
FROM stg_customer s
LEFT JOIN dim_customer d
  ON d.customer_id = s.customer_id AND d.is_current = TRUE
WHERE d.customer_id IS NULL;
```
Step 2 works because step 1 already closed the changed rows, so they no longer have a current version. Run both in one transaction where the platform allows it.
### Funnel
Get the first time each user reached each step, then count the users whose steps are in order.
```sql run View, cart, buy
WITH f AS (
  SELECT user_id,
         MIN(CASE WHEN event_type = 'view' THEN event_ts END) AS viewed,
         MIN(CASE WHEN event_type = 'cart' THEN event_ts END) AS carted,
         MIN(CASE WHEN event_type = 'buy'  THEN event_ts END) AS bought
  FROM events GROUP BY user_id
)
SELECT COUNT(viewed) AS viewed,
       COUNT(CASE WHEN carted > viewed THEN 1 END) AS then_cart,
       COUNT(CASE WHEN carted > viewed AND bought > carted THEN 1 END) AS then_buy
FROM f;
```
## CHEAT
### Phrase to pattern
"Latest", "current", "dedupe" :: `ROW_NUMBER() ... = 1`
"Top N per group" :: `DENSE_RANK() <= N`
"Consecutive", "streak" :: date minus `ROW_NUMBER()`
"Session", "until it changes" :: flag with `LAG`, then running `SUM`
"Compared with last month" :: `LAG()`
"At the time of" :: `LEAD` to build ranges, then range join
"Never", "without" :: `NOT EXISTS`
"All of these" (relational division) :: `HAVING COUNT(DISTINCT x) = n`
"Hierarchy" :: recursive CTE
"Rows to columns" :: `SUM(CASE ...)`
"Fill missing days" :: calendar table `LEFT JOIN` facts
### Ranges
Valid at time t :: `t >= start AND (t < end OR end IS NULL)`
Overlap :: `a.start < b.end AND b.start < a.end`
Unique pairs :: `a.id < b.id`
### Window frames
Default with `ORDER BY` :: `RANGE UNBOUNDED PRECEDING` to current row, ties included
Whole partition :: `ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING`
Last 7 rows :: `ROWS 6 PRECEDING`
## TRAPS
### Streaks with duplicate dates
```sql
date(login_date, '-' || ROW_NUMBER() OVER (...) || ' days')  -- on raw logins
```
WHY: Two logins on one day get different row numbers, so the island key shifts and one streak splits in two.
RIGHT
```sql
WITH d AS (SELECT DISTINCT user_id, login_date FROM logins)
-- then number the rows of d
```
### Dedupe without a tie-breaker
```sql
ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC)
```
WHY: If two rows share the same timestamp, the engine may choose either. The same job can then give different results on each run.
RIGHT
```sql
ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC, ingest_id DESC)
```
### ROWS used as days
```sql
AVG(sales) OVER (ORDER BY sale_date ROWS 6 PRECEDING) -- "7-day average"
```
WHY: This averages the last 7 rows. If some days have no row, it reaches back further than a week.
RIGHT
```sql
-- calendar LEFT JOIN sales first, with COALESCE(sales, 0)
AVG(sales) OVER (ORDER BY cal_date ROWS 6 PRECEDING)
```
### Inclusive ends on both sides
```sql
ON o.order_date BETWEEN p.valid_from AND p.valid_to
```
WHY: On the change day an order matches both the old and the new price, so it is counted twice.
RIGHT
```sql
ON o.order_date >= p.valid_from
AND (o.order_date < p.valid_to OR p.valid_to IS NULL)
```
### MERGE with duplicate source keys
```sql
MERGE INTO dim d USING raw_updates s ON d.id = s.id ...
```
WHY: If two source rows match one target row, most engines raise an error, because the result would be ambiguous.
RIGHT
```sql
USING (
  SELECT * FROM raw_updates
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id ORDER BY updated_at DESC) = 1
) s
```
## QA
Q: How do you delete duplicates but keep one row?
Rank with `ROW_NUMBER` over the business key and keep `rn = 1`. On warehouses, the simplest route is to write the clean rows to a new table and swap it in. Then explain how you stop duplicates arriving again: a `MERGE` on the key, plus a uniqueness test.
Q: Explain gaps and islands in one minute.
For consecutive dates, the date rises by 1 and the row number rises by 1, so their difference stays constant. A gap changes the difference. Group by that difference to get one row per streak.
Q: How do you find users active on 3 or more days in a row?
Build the islands and add `HAVING COUNT(*) >= 3`. A shorter option after removing duplicates: compare each date with `LAG(login_date, 2)`. If it is exactly 2 days earlier, that is a 3-day streak.
Q: How do you find customers who bought both a pen and a book?
```sql run
SELECT o.customer_id
FROM orders o JOIN order_items i ON i.order_id = o.order_id
WHERE i.product IN ('pen', 'book')
GROUP BY o.customer_id
HAVING COUNT(DISTINCT i.product) = 2;
```
Q: How do you calculate a median?
Use `MEDIAN(x)` in Snowflake and Databricks, or `PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY x)`. By hand: number the rows, count them, and average the middle one or two. On very large data, ask whether an approximate percentile is good enough.
Q: How do you fill missing dates in a report?
Left join from a calendar table to the facts and wrap the measure in `COALESCE(x, 0)`. For a report per customer per day, cross join customers with dates first.
Q: How do you carry the last known value forward?
Use `LAST_VALUE(x IGNORE NULLS) OVER (PARTITION BY k ORDER BY d ROWS UNBOUNDED PRECEDING)`. Without `IGNORE NULLS`, use `COUNT(x) OVER (...)` to number groups, then take `MAX(x)` per group.
Q: How do you compute year-over-year growth?
Aggregate to month, then self join on the same month a year earlier. `LAG(x, 12)` is shorter, but it is only right when every month has a row. Divide by `NULLIF(previous, 0)`.
Q: How do you compare two tables?
Full outer join on the key and look for missing keys or differing columns, using null-safe comparison. Or run `EXCEPT` both ways. Start with row counts and key totals, because they are cheap.
Q: How would you load SCD type 2 when changes arrive late?
Do not only close the current row. Find the version whose range contains the late timestamp, split it and rebuild the ranges for that key with `LEAD(valid_from)`. Recomputing all versions of the affected keys is simpler and safe to re-run.
Q: How do you find the peak number of concurrent sessions?
Turn each session into two events, +1 at the start and -1 at the end. Take a running sum by time and read the maximum. Process ends before starts at the same time if the ranges are half-open.
## QUIZ
? "Longest run of consecutive login days" is which pattern?
- Sessionization
+ Gaps and islands
- Pivot
- As-of join
> Date minus row number stays constant within a run.
? How do you start a new session after 30 minutes without activity?
- `NTILE(30)`
- `RANK()` by timestamp
+ `LAG` to flag the gap, then a running `SUM`
- `GROUP BY` hour
> The running sum of the flags becomes the session number.
? Which condition finds overlapping half-open ranges?
- `a.start = b.start`
- `a.start BETWEEN b.start AND b.end`
+ `a.start < b.end AND b.start < a.end`
- `a.end = b.start`
> The `BETWEEN` version misses the case where A starts before B.
? You need exactly one row per customer, always the same one. What do you add to `ROW_NUMBER`?
- `DISTINCT`
+ A unique tie-breaker in `ORDER BY`
- A larger partition
- `RANGE` frame
> Without one, tied rows can swap places between runs.
? What is the best way to get "customers who bought all 3 products"?
- `WHERE product IN (...)` only
+ `HAVING COUNT(DISTINCT product) = 3`
- `WHERE product = 'a' AND product = 'b' AND product = 'c'`
- `UNION` of three queries
> One row has only one product, so the `AND` version can never be true. The `UNION` finds customers who bought any of them.
? What does `ROWS 6 PRECEDING` include?
- 6 rows
+ 7 rows, counting the current one
- 6 days
- 7 days
> The short form ends at the current row: 6 before it, plus itself.
? What does `LEAD(valid_from)` give you in a price history?
- The previous price
- The first price
+ The end of the current validity range
- The number of changes
> The next version's start is this version's exclusive end.
? Why does an SCD2 load need two actions for a changed row?
+ The old version must be closed and a new one inserted
- To update the surrogate key
- To delete history
- To avoid a primary key
> Type 2 keeps history, so one change touches two rows.
? In a recursive CTE, what stops the recursion?
- The first duplicate
- `ORDER BY`
+ The recursive part returns no new rows
- The `SELECT` outside the CTE
> A cycle in the data would never stop, so add a depth limit.
