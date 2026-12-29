# SQL tricks and traps | SQL | Queries that run without an error and give the wrong answer. Interviewers love these.
## LESSONS
### How to spot a trap in 30 seconds
Run through these six questions on any query you are shown.

- **NULLs:** can any compared column be NULL?
- **Fan-out:** can the join key repeat on either side?
- **Filter place:** is a `WHERE` on the right table of a `LEFT JOIN`?
- **Ties:** is the `ORDER BY` in the window unique?
- **Types:** integer division, text compared with numbers, date compared with timestamp?
- **Empty input:** what comes back when no rows match?

Say the check out loud. It shows how you think, even if this query turns out to be fine.
### Fan-out: the silent double count
When you join a table at order grain to one at item grain, order amounts repeat. The query runs, and the total is too high.
```sql run See the inflation
SELECT (SELECT SUM(amount) FROM orders) AS true_total,
       SUM(o.amount) AS after_join
FROM orders o LEFT JOIN order_items i ON i.order_id = o.order_id;
```
Fix it by bringing the many side to the right grain **before** the join.
```sql run Aggregate first
WITH items AS (
  SELECT order_id, SUM(qty) AS qty FROM order_items GROUP BY order_id
)
SELECT SUM(o.amount) AS amount, SUM(i.qty) AS qty
FROM orders o LEFT JOIN items i ON i.order_id = o.order_id;
```
`SUM(DISTINCT amount)` is not a fix. Two different orders can have the same amount.
### ON or WHERE in a left join
A condition in `ON` decides which right rows match. A condition in `WHERE` decides which finished rows survive, and it removes the NULL rows you wanted to keep.
```sql run Keeps every customer
SELECT c.name, COUNT(o.order_id) AS cancelled_orders
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.status = 'cancelled'
GROUP BY c.customer_id, c.name;
```
Also note `COUNT(o.order_id)`. `COUNT(*)` would give 1 for customers with no match, because their NULL row is still a row.
### Default window frames
With `ORDER BY`, the default frame is `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. That has two surprises.

- Tied rows share one running total, because `RANGE` treats them as the same position.
- `LAST_VALUE` returns the current row's own value (or a tied one), because the frame ends there.

```sql run Default frame vs ROWS
SELECT name, salary,
       SUM(salary) OVER (ORDER BY salary) AS default_range,
       SUM(salary) OVER (ORDER BY salary, emp_id ROWS UNBOUNDED PRECEDING) AS with_rows
FROM employees ORDER BY salary, emp_id;
```
Snowflake uses a different default for `FIRST_VALUE`, `LAST_VALUE` and `NTH_VALUE`: the whole partition. That is one more reason to write the frame.
### Dates and timestamps
```sql Loses most of the last day
WHERE order_ts BETWEEN '2024-03-01' AND '2024-03-31'
-- '2024-03-31' means midnight, so 31 March 10:00 is excluded
```
```sql Always half-open
WHERE order_ts >= '2024-03-01' AND order_ts < '2024-04-01'
```
- Store in UTC and convert when you report. Decide whose "day" the report uses.
- Adding a month to 31 January clips to the end of February. Going back a month does not return to the 31st.
- Week start differs by engine and setting. State it in the query.
### Useful tricks
- **Boolean counts:** `COUNT_IF(cond)` in Snowflake and Databricks, `SUM(CASE ...)` everywhere.
- **Safe casts:** `TRY_CAST(x AS INT)` returns NULL instead of failing.
- **Row with the max:** `MAX_BY(value, ts)` in Snowflake and Databricks.
- **All columns except some:** `SELECT * EXCLUDE (a)` in Snowflake, `* EXCEPT (a)` in Databricks.
- **Change detection:** hash the tracked columns with a separator, so `'ab','c'` and `'a','bc'` differ.
- **Ignore order when comparing:** `EXCEPT` both ways.
## CHEAT
### Silent wrong answers
`NOT IN` with a NULL :: Returns nothing. Use `NOT EXISTS`
`WHERE` on the right table :: Left join turns into inner. Move it to `ON`
`col <> 'x'` :: Drops NULL rows too. Add `OR col IS NULL`
`COUNT(*)` after `LEFT JOIN` :: Counts unmatched rows as 1. Count a right key
`SUM` after a one-to-many join :: Double counts. Aggregate first
`BETWEEN` on timestamps :: Loses the last day. Use `>=` and `<`
`LAST_VALUE` default frame :: Returns the current row. Write the full frame
`UNION` :: Removes real duplicate rows. Use `UNION ALL`
`AND` with `OR` :: `AND` binds first. Use brackets
### Integer division: 3 / 4
SQL Server, Fabric, SQLite, PostgreSQL :: 0
Snowflake, Spark, Databricks :: 0.75
Safe everywhere :: `3 * 1.0 / 4`
### NULL sort order, ascending
Snowflake, PostgreSQL :: Last by default
Spark, Databricks, SQL Server, Fabric, SQLite :: First by default
Be explicit :: `NULLS LAST`, or a `CASE` in T-SQL
### Text comparison
Case sensitive by default :: Snowflake, Spark, and Fabric Warehouse
Depends on collation :: SQL Server, often case insensitive
Safe :: `LOWER(a) = LOWER(b)`, or clean it upstream
## TRAPS
### NOT IN with a NULL
```sql run Returns nothing
SELECT name FROM customers
WHERE customer_id NOT IN (SELECT customer_id FROM orders);
```
WHY: One order has a NULL customer. `x NOT IN (1, NULL)` means `x <> 1 AND x <> NULL`, which is never TRUE.
RIGHT
```sql run Echo and Flux
SELECT name FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);
```
### Left join undone by WHERE
```sql run Loses customers
SELECT c.name, o.order_id FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.amount > 250;
```
WHY: For customers with no order, `o.amount` is NULL, so `WHERE` drops them.
RIGHT
```sql run Keeps all customers
SELECT c.name, o.order_id FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.amount > 250;
```
### Not equal drops NULLs
```sql run Jo is missing
SELECT name FROM employees WHERE dept_id <> 10;
```
WHY: `NULL <> 10` is UNKNOWN. People with no department vanish without a warning.
RIGHT
```sql run
SELECT name FROM employees WHERE dept_id <> 10 OR dept_id IS NULL;
```
### LAST_VALUE returns the current row
```sql run Not the lowest salary
SELECT name, salary,
       LAST_VALUE(name) OVER (ORDER BY salary DESC, emp_id) AS lowest_paid
FROM employees;
```
WHY: The default frame ends at the current row, so the last value so far is the row itself.
RIGHT
```sql run Full frame
SELECT name, salary,
       LAST_VALUE(name) OVER (ORDER BY salary DESC, emp_id
         ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS lowest_paid
FROM employees;
```
### AND and OR without brackets
```sql run Ignores status for customer 1
SELECT * FROM orders WHERE customer_id = 1 OR customer_id = 2 AND status = 'paid';
```
WHY: `AND` runs before `OR`, so this means customer 1 with any status, or customer 2 when paid. Here customer 1 has only paid orders, so the bug stays hidden until the data changes.
RIGHT
```sql run
SELECT * FROM orders WHERE customer_id IN (1, 2) AND status = 'paid';
```
### COUNT(*) after a left join
```sql run Says 1 for customers with no orders
SELECT c.name, COUNT(*) AS orders FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id GROUP BY c.name;
```
WHY: An unmatched customer still has one row, filled with NULLs.
RIGHT
```sql run
SELECT c.name, COUNT(o.order_id) AS orders FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id GROUP BY c.name;
```
### DISTINCT to hide a bad join
```sql
SELECT DISTINCT c.name, o.amount FROM customers c JOIN orders o ...
```
WHY: It hides the duplicates and also removes real rows that happen to match. The join is still wrong.
RIGHT
```sql
-- Find the key that repeats, then fix the grain
SELECT customer_id, COUNT(*) FROM customers GROUP BY customer_id HAVING COUNT(*) > 1;
```
### Joining on NULL keys
```sql
ON a.region = b.region   -- both can be NULL
```
WHY: NULL never equals NULL, so those rows do not match. In a `MERGE` this inserts the same row again on every run.
RIGHT
```sql
ON a.region IS NOT DISTINCT FROM b.region   -- or a <=> b in Spark
```
## QA
Q: A total doubled after someone added a join. How do you debug it?
- Count rows before and after the join.
- Check the uniqueness of the join key on each side with `GROUP BY key HAVING COUNT(*) > 1`.
- State the grain of each table, aggregate the many side first, then join.
- Add a uniqueness test so it fails loudly next time.
Q: Why does NOT IN return no rows?
Because the subquery contains a NULL. The comparison with NULL is UNKNOWN, so the whole condition is never TRUE. Use `NOT EXISTS`.
Q: What is the difference between a condition in ON and in WHERE?
For an inner join, the result is the same. For a left join, `ON` controls matching and keeps all left rows, while `WHERE` filters after the join and can remove them.
Q: What is the default window frame?
With `ORDER BY`: `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. Without `ORDER BY`: the whole partition. Write `ROWS` for running totals.
Q: Is SELECT DISTINCT a code smell?
Often. It is fine for a real list of unique values. It is a smell when added to remove unexpected duplicates, because that hides a grain problem.
Q: Why is BETWEEN risky with timestamps?
It includes both ends, and a bare date means midnight. So the last day is almost all lost. Use `>= start AND < next_start`.
Q: What does COUNT(1) do compared with COUNT(*)?
The same thing. Both count rows, and there is no performance difference in modern engines. `COUNT(col)` is different, since it skips NULLs.
Q: Is GROUP BY output sorted?
No. It may look sorted because of how the engine ran, but only `ORDER BY` guarantees order. The same goes for subqueries: an `ORDER BY` inside one is not kept.
Q: How do NULLs behave in a UNIQUE check?
It depends on the engine. Standard SQL allows several NULLs in a unique column. Warehouses such as Snowflake accept `UNIQUE` and `PRIMARY KEY` on standard tables but do not enforce them, so test uniqueness yourself.
Q: Two reports show different revenue. What do you check first?
Definitions before code: status filters, refunds, tax, currency, time zone and date column. Then the grain and joins. Then freshness. Find one order that differs and trace it through both.
## QUIZ
? What does `WHERE x NOT IN (1, 2, NULL)` return?
- All rows except 1 and 2
- Rows where x is NULL
+ No rows
- An error
> The comparison with NULL is never TRUE.
? In a `LEFT JOIN`, where does a filter on the right table go to keep all left rows?
+ `ON`
- `WHERE`
- `HAVING`
- `ORDER BY`
> In `WHERE` it removes the unmatched rows.
? Which fixes a double count after joining orders to items?
- `SUM(DISTINCT amount)`
- `SELECT DISTINCT`
+ Aggregate items to one row per order first
- A `FULL JOIN`
> The `DISTINCT` options also remove real repeated values.
? A customer has no orders. What does `COUNT(*)` show after a left join and `GROUP BY` customer?
- 0
+ 1
- NULL
- The row is missing
> The unmatched left row still counts. Count a column from the right table instead.
? Which filter covers all of March for a timestamp column?
- `BETWEEN '2024-03-01' AND '2024-03-31'`
+ `>= '2024-03-01' AND < '2024-04-01'`
- `> '2024-03-01' AND < '2024-03-31'`
- `LIKE '2024-03'`
> Half-open ranges need no thought about hours or month length.
? Which engine returns 0 for `SELECT 1 / 2`?
- Snowflake
- Databricks
+ Fabric Warehouse
- None of them
> T-SQL does integer division when both sides are integers.
? Two rows tie in `SUM(x) OVER (ORDER BY d)`. What do they show?
- Different running totals
+ The same total, including both rows
- NULL
- An error
> The default `RANGE` frame includes all peers of the current row. Use `ROWS` and a unique order.
? `status <> 'paid'` is applied to a row where status is NULL. What happens?
- It is kept
+ It is dropped
- It raises an error
- It depends on the index
> UNKNOWN is not TRUE. Add `OR status IS NULL`.
? Which gives a guaranteed row order?
- `GROUP BY`
- A window `ORDER BY`
- `ORDER BY` in a subquery
+ `ORDER BY` on the outer query
> Everything else is an accident of the plan.
