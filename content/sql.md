# SQL core | SQL | Execution order, joins, NULLs, grouping and window functions: the base every interview starts from.
## LESSONS
### The order SQL really runs in
You write `SELECT` first, but the engine evaluates it near the end. Most "why does this fail?" questions come down to this order.

| Step | Clause | What it does |
|---|---|---|
| 1 | `FROM` / `JOIN` | Builds the row set |
| 2 | `WHERE` | Filters single rows |
| 3 | `GROUP BY` | Collapses rows into groups |
| 4 | `HAVING` | Filters groups |
| 5 | Window functions | Compute over the rows that are left |
| 6 | `QUALIFY` | Filters on window results (Snowflake, Databricks) |
| 7 | `SELECT` / `DISTINCT` | Projects, then removes duplicates |
| 8 | `ORDER BY`, `LIMIT` | Sorts, then cuts |

- A `SELECT` alias is not visible in `WHERE` in standard SQL, because `WHERE` ran earlier.
- A window function cannot go in `WHERE`. Wrap it in a CTE, or use `QUALIFY`.
- This is the logical order. The optimizer may do the work differently as long as the answer is the same.

```sql run Filter rows, then groups
SELECT dept_id, COUNT(*) AS people, AVG(salary) AS avg_salary
FROM employees
WHERE hire_date >= '2020-01-01'   -- rows
GROUP BY dept_id
HAVING COUNT(*) >= 2              -- groups
ORDER BY avg_salary DESC;
```
### Joins and what they do to row counts
Before you write a join, say the **grain** of each side: what does one row mean? That tells you whether rows will multiply.

| Join | Keeps |
|---|---|
| `INNER` | Matching rows only |
| `LEFT` | All left rows, NULLs where there is no match |
| `FULL` | All rows from both sides |
| `CROSS` | Every combination |
| Semi (`EXISTS`) | Left rows that have a match, never duplicated |
| Anti (`NOT EXISTS`) | Left rows that have no match |

```sql run Customers with no orders
SELECT c.customer_id, c.name
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id
);
```
```sql run Self join: who earns more than their manager?
SELECT e.name, e.salary, m.name AS manager, m.salary AS manager_salary
FROM employees e
JOIN employees m ON m.emp_id = e.manager_id
WHERE e.salary > m.salary;
```
### NULL and three-valued logic
NULL means "unknown". A comparison with NULL gives UNKNOWN, and `WHERE` keeps only TRUE.

- `x = NULL` is never true. Use `x IS NULL`.
- `COUNT(*)` counts rows. `COUNT(col)` counts rows where `col` is not NULL.
- `AVG`, `SUM`, `MIN` and `MAX` ignore NULLs. `SUM` over zero rows returns NULL, not 0.
- `GROUP BY` and `DISTINCT` put all NULLs in one group.
- For null-safe equality use `IS NOT DISTINCT FROM`, or `<=>` in Spark.

```sql run Count rows vs count values
SELECT COUNT(*) AS rows_total,
       COUNT(dept_id) AS with_dept,
       COUNT(DISTINCT dept_id) AS distinct_depts
FROM employees;
```
### Conditional aggregation
Put a `CASE` inside an aggregate to get several filtered metrics in one scan. It works in every engine and replaces many self joins.
```sql run One pass, three metrics
SELECT substr(order_date, 1, 7) AS month,
       SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END) AS paid_amount,
       COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled_orders,
       ROUND(100.0 * COUNT(CASE WHEN status = 'paid' THEN 1 END) / COUNT(*), 1) AS paid_pct
FROM orders
GROUP BY substr(order_date, 1, 7)
ORDER BY month;
```
Leave out the `ELSE` inside `COUNT`: `COUNT(CASE ... ELSE 0 END)` counts every row, because 0 is not NULL.
### Window functions
A window function computes across related rows **without collapsing them**. Read it as: for each row, look at its partition, in this order, within this frame.

| Function | Salaries 120, 120, 90 give |
|---|---|
| `ROW_NUMBER()` | 1, 2, 3 (ties broken arbitrarily) |
| `RANK()` | 1, 1, 3 (leaves a gap) |
| `DENSE_RANK()` | 1, 1, 2 (no gap) |

```sql run Three rankings side by side
SELECT name, dept_id, salary,
       ROW_NUMBER() OVER (PARTITION BY dept_id ORDER BY salary DESC, emp_id) AS rn,
       RANK()       OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rnk,
       DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS drnk
FROM employees
WHERE dept_id IS NOT NULL;
```
```sql run LAG for change since the previous row
SELECT customer_id, order_date, amount,
       amount - LAG(amount) OVER (PARTITION BY customer_id ORDER BY order_date) AS change
FROM orders
WHERE status = 'paid' AND customer_id IS NOT NULL;
```
### CTEs, subqueries and temp tables
- **CTE**: names a step so the query reads top to bottom. In most engines it is not guaranteed to be stored, so using it twice may compute it twice.
- **Correlated subquery**: refers to the outer row. Clear, but it can be slow if the engine cannot turn it into a join.
- **Temp table**: physically stored. Use it when an expensive step is reused many times.

```sql run Above the department average
WITH dept_avg AS (
  SELECT dept_id, AVG(salary) AS avg_salary
  FROM employees
  GROUP BY dept_id
)
SELECT e.name, e.salary, ROUND(d.avg_salary, 1) AS dept_average
FROM employees e
JOIN dept_avg d ON d.dept_id = e.dept_id
WHERE e.salary > d.avg_salary;
```
### Making a query faster
Work through this list out loud when asked "the query is slow, what do you do?"

- Read the plan first: `EXPLAIN`, or the query profile in the UI. Find the step with the most rows or time.
- Read less: select only the columns you need, and filter on the partition or cluster column.
- Keep filters **sargable**: do not wrap the filtered column in a function.
- Check for fan-out: does a join produce far more rows than either input?
- Aggregate before joining when the join only needs totals.
- Replace `DISTINCT` that hides duplicates with a correct join.
- On distributed engines, look for shuffle, skew and spill to disk.

```sql Wrap the constant, not the column
-- May stop pruning, depending on the engine: function on the column
WHERE CAST(order_ts AS DATE) = '2024-03-01'

-- Prunes: plain range on the column
WHERE order_ts >= '2024-03-01' AND order_ts < '2024-03-02'
```
## CHEAT
### Logical order
Order :: `FROM` → `WHERE` → `GROUP BY` → `HAVING` → window → `QUALIFY` → `SELECT` → `DISTINCT` → `ORDER BY` → `LIMIT`
`WHERE` vs `HAVING` :: Rows before grouping vs groups after
### Joins
Anti join :: `WHERE NOT EXISTS (...)`, safe with NULLs
Semi join :: `WHERE EXISTS (...)`, never duplicates
Filter on the right table :: Put it in `ON` to keep a `LEFT JOIN` a left join
Rows after a join :: For each key: left count × right count
### Windows
Latest row per key :: `ROW_NUMBER() OVER (PARTITION BY k ORDER BY ts DESC) = 1`
Top N with ties :: `DENSE_RANK() <= N`
Running total :: `SUM(x) OVER (ORDER BY d ROWS UNBOUNDED PRECEDING)`
7-row average :: `AVG(x) OVER (ORDER BY d ROWS 6 PRECEDING)`
Previous / next :: `LAG(x)` / `LEAD(x)`
Share of total :: `x * 1.0 / SUM(x) OVER ()`
### NULL
Test :: `IS NULL`, never `= NULL`
Default :: `COALESCE(x, 0)`
Avoid divide by zero :: `a / NULLIF(b, 0)`
Null-safe equals :: `IS NOT DISTINCT FROM`, `<=>` in Spark
### Set operators
`UNION ALL` :: Keeps duplicates, cheap
`UNION` :: Removes duplicates, costs a sort or hash
`EXCEPT` :: Rows in the first set but not the second
## TRAPS
### Using a SELECT alias in WHERE
```sql
SELECT amount * 0.2 AS tax FROM orders WHERE tax > 10;
```
WHY: `WHERE` is evaluated before `SELECT`, so standard SQL has no `tax` yet. Some engines, such as Snowflake and SQLite, allow it, but do not rely on it.
RIGHT
```sql
SELECT amount * 0.2 AS tax FROM orders WHERE amount * 0.2 > 10;
```
### Filtering on a window function
```sql
SELECT * FROM orders
WHERE ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_date DESC) = 1;
```
WHY: Window functions run after `WHERE`, so this is an error in every major engine.
RIGHT
```sql run Works everywhere
WITH r AS (
  SELECT o.*, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_date DESC, order_id DESC) AS rn
  FROM orders o
)
SELECT * FROM r WHERE rn = 1;
```
### Comparing with = NULL
```sql run Returns no rows
SELECT * FROM employees WHERE manager_id = NULL;
```
WHY: The comparison gives UNKNOWN for every row, and `WHERE` keeps only TRUE. There is no error to warn you.
RIGHT
```sql run
SELECT * FROM employees WHERE manager_id IS NULL;
```
### ELSE 0 inside COUNT
```sql run Counts every order
SELECT COUNT(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid FROM orders;
```
WHY: `COUNT` counts non-NULL values, and 0 is not NULL.
RIGHT
```sql run
SELECT COUNT(CASE WHEN status = 'paid' THEN 1 END) AS paid FROM orders;
```
### Averaging averages
```sql run Unweighted
SELECT AVG(avg_salary) AS wrong FROM (
  SELECT dept_id, AVG(salary) AS avg_salary FROM employees GROUP BY dept_id
);
```
WHY: Each department counts the same, whatever its size. Ratios and averages cannot be averaged again.
RIGHT
```sql run Back to the row grain
SELECT AVG(salary) AS correct FROM employees;
```
## QA
Q: What is the difference between WHERE and HAVING?
`WHERE` filters rows before grouping. `HAVING` filters groups after aggregation, so it can use `COUNT(*)` or `SUM(x)`. Put a condition in `WHERE` whenever it does not need an aggregate, because fewer rows reach the grouping step.
Q: ROW_NUMBER, RANK and DENSE_RANK: when do you use each?
- `ROW_NUMBER` for exactly one row per key, such as deduplication. Add a tie-breaker so it is repeatable.
- `RANK` for competition ranking with gaps (1, 1, 3).
- `DENSE_RANK` for "Nth highest value" and top N with ties (1, 1, 2).
Q: How do you find the second highest salary?
Use `DENSE_RANK` so ties do not break it.
```sql run
SELECT DISTINCT salary FROM (
  SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r FROM employees
) WHERE r = 2;
```
If there is no second salary this returns no row. Ask whether they want NULL in that case.
Q: EXISTS or IN?
For the positive case, modern optimizers usually produce the same semi join. For the negative case prefer `NOT EXISTS`, because `NOT IN` returns nothing if the subquery contains a NULL.
Q: UNION or UNION ALL?
`UNION ALL` appends. `UNION` also removes duplicate rows, which costs a sort or hash and can hide a data problem. Use `UNION ALL` unless you need the deduplication.
Q: What does "grain" mean and why ask about it first?
Grain is what one row stands for, such as "one row per order line". It decides which keys are unique, whether a join multiplies rows and which measures can be summed.
Q: Does a CTE improve performance?
Not by itself. It improves readability. Many engines inline it, so using it twice may run it twice. If a heavy step is reused, materialise it in a temp table or model.
Q: What is a sargable predicate?
One the engine can use to skip data, through an index, partition pruning or min/max file statistics. `order_ts >= '2024-01-01'` is sargable. `YEAR(order_ts) = 2024` often is not.
Q: What is the difference between DELETE, TRUNCATE and DROP?
- `DELETE` removes the rows you select.
- `TRUNCATE` removes all rows and keeps the table.
- `DROP` removes the table itself.

Transaction and recovery behaviour differs by platform. Snowflake Time Travel and Delta history can both recover from mistakes within their retention period.
Q: How do you check that a rewritten query is correct?
Compare row counts and key totals, then run `EXCEPT` in both directions. Both should return zero rows. `EXCEPT` ignores duplicates, so also check counts per key.
Q: What is a correlated subquery?
A subquery that refers to a column of the outer query, so logically it runs per outer row. Optimizers often rewrite it as a join. A window function or a pre-aggregated join is the usual replacement.
## QUIZ
? Which clause can filter on `SUM(amount) > 100`?
- `WHERE`
+ `HAVING`
- `GROUP BY`
- `ON`
> `HAVING` runs after grouping, when the sum exists.
? Salaries are 100, 100, 90. What does `RANK()` (highest first) give the 90?
- 1
- 2
+ 3
- NULL
> Two rows share rank 1, so `RANK` skips 2. `DENSE_RANK` would give 2.
? A left table has 1 row for key A. The right table has 3 rows for key A. How many rows does an inner join give for A?
- 1
+ 3
- 4
- 0
> Rows per key multiply: 1 × 3.
? What does `SUM(amount)` return when no rows match (no `GROUP BY`)?
- 0
+ NULL
- An error
- No rows
> An aggregate without `GROUP BY` always returns one row, and the `SUM` of nothing is NULL. Wrap it in `COALESCE`.
? Which predicate is best for partition pruning on `order_ts`?
- `YEAR(order_ts) = 2024`
- `CAST(order_ts AS VARCHAR) LIKE '2024%'`
+ `order_ts >= '2024-01-01' AND order_ts < '2025-01-01'`
- `DATE_TRUNC('year', order_ts) = '2024-01-01'`
> A plain range on the raw column lets the engine compare against stored min/max values.
? Which function guarantees exactly one row per key when you filter `= 1`?
+ `ROW_NUMBER()`
- `RANK()`
- `DENSE_RANK()`
- `NTILE(2)`
> `RANK` and `DENSE_RANK` can both give 1 to several tied rows.
? What does `COUNT(DISTINCT dept_id)` do with NULLs?
- Counts them as one value
+ Ignores them
- Returns NULL
- Raises an error
> `COUNT` on an expression skips NULLs, with or without `DISTINCT`.
? Where can you NOT use a window function directly?
- `SELECT`
- `ORDER BY`
+ `WHERE`
- `QUALIFY`
> `WHERE` is evaluated before windows. Use a CTE or `QUALIFY`.
? Which returns left rows without a match, safely, even when the right side has NULL keys?
- `NOT IN (subquery)`
+ `NOT EXISTS (subquery)`
- `INNER JOIN`
- `CROSS JOIN`
> `NOT EXISTS` only asks whether a matching row was found, so NULLs on the right do no harm.
