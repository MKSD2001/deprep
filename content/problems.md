### Paid revenue per month | Easy | grouping
Return month (`YYYY-MM`) and total paid amount, oldest month first.
HINT: `substr(order_date, 1, 7)` gives the month. Filter status before grouping.
```sql
SELECT substr(order_date, 1, 7) AS month, SUM(amount) AS revenue
FROM orders WHERE status = 'paid'
GROUP BY substr(order_date, 1, 7) ORDER BY month;
```
ORDERED
### Employees with no department | Easy | NULL
Return the name of every employee without a department.
HINT: `= NULL` never matches.
```sql
SELECT name FROM employees WHERE dept_id IS NULL;
```
### Departments with nobody | Easy | anti join
Return the name of each department that has no employees.
HINT: Use `NOT EXISTS`. One employee has a NULL department, so `NOT IN` fails here.
```sql
SELECT dept_name FROM departments d
WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.dept_id = d.dept_id);
```
### Orders per customer, zeros included | Easy | left join
Return customer name and number of orders. Customers with no orders must show 0.
HINT: Count a column from `orders`, not `*`.
```sql
SELECT c.name, COUNT(o.order_id) AS orders
FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.name;
```
### Second highest salary | Easy | ranking
Return the second highest distinct salary in the company.
HINT: `DENSE_RANK` treats ties as one position.
```sql
SELECT DISTINCT salary FROM (
  SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r FROM employees
) WHERE r = 2;
```
### Paid more than the manager | Easy | self join
Return the names of employees who earn more than their manager.
HINT: Join `employees` to itself on `manager_id = emp_id`.
```sql
SELECT e.name FROM employees e
JOIN employees m ON m.emp_id = e.manager_id
WHERE e.salary > m.salary;
```
### Latest city per customer | Medium | dedupe
From `customer_updates`, return customer_id and the most recent city.
HINT: `ROW_NUMBER` per customer, newest first.
```sql
SELECT customer_id, city FROM (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC, city) AS rn
  FROM customer_updates
) WHERE rn = 1;
```
### Top two salaries per department | Medium | top N
Return dept_id, name and salary for people with one of the two highest distinct salaries in their department. Skip people with no department.
HINT: Ties count, so use `DENSE_RANK`.
```sql
SELECT dept_id, name, salary FROM (
  SELECT *, DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS r
  FROM employees WHERE dept_id IS NOT NULL
) WHERE r <= 2;
```
### Running paid revenue | Medium | windows
For paid orders return order_id, amount and the running total, ordered by date and then order_id.
HINT: Use `ROWS UNBOUNDED PRECEDING`.
```sql
SELECT order_id, amount,
       SUM(amount) OVER (ORDER BY order_date, order_id ROWS UNBOUNDED PRECEDING) AS running
FROM orders WHERE status = 'paid' ORDER BY order_date, order_id;
```
ORDERED
### Share of revenue by country | Medium | windows
For paid orders with a known customer, return country and its percentage of the total, rounded to 1 decimal.
HINT: Use a window over the grouped sums: `SUM(SUM(amount)) OVER ()`. Multiply by `100.0`.
```sql
SELECT c.country, ROUND(100.0 * SUM(o.amount) / SUM(SUM(o.amount)) OVER (), 1) AS pct
FROM orders o JOIN customers c ON c.customer_id = o.customer_id
WHERE o.status = 'paid' GROUP BY c.country;
```
### Days since the previous order | Medium | LAG
For each order with a known customer, return customer_id, order_id and the days since that customer's previous order. The first order shows NULL.
HINT: `julianday(a) - julianday(b)` gives days.
```sql
SELECT customer_id, order_id,
       julianday(order_date) - julianday(LAG(order_date) OVER (PARTITION BY customer_id ORDER BY order_date)) AS days
FROM orders WHERE customer_id IS NOT NULL;
```
### Bought both pen and book | Medium | division
Return the customer_id of customers who ordered both a pen and a book, in any orders and any status.
HINT: Filter to the two products, group by customer, then count distinct products.
```sql
SELECT o.customer_id FROM orders o JOIN order_items i ON i.order_id = o.order_id
WHERE i.product IN ('pen', 'book')
GROUP BY o.customer_id HAVING COUNT(DISTINCT i.product) = 2;
```
### Revenue without double counting | Medium | fan-out
In one row, return the total amount of all orders and the total quantity of all items.
HINT: Bring items to one row per order before joining. Some orders have no items.
```sql
WITH i AS (SELECT order_id, SUM(qty) AS qty FROM order_items GROUP BY order_id)
SELECT SUM(o.amount), SUM(i.qty) FROM orders o LEFT JOIN i ON i.order_id = o.order_id;
```
### Longest login streak | Hard | gaps and islands
Return user_id and the length of their longest run of consecutive login days.
HINT: Remove duplicate days. Then subtract `ROW_NUMBER()` days from the date to name each run.
```sql
WITH d AS (SELECT DISTINCT user_id, login_date FROM logins),
g AS (SELECT user_id, julianday(login_date) - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date) AS k FROM d),
s AS (SELECT user_id, COUNT(*) AS days FROM g GROUP BY user_id, k)
SELECT user_id, MAX(days) FROM s GROUP BY user_id;
```
### Sessions per user | Hard | sessionization
A session ends after more than 30 minutes without an event. Return user_id and the number of sessions.
HINT: Flag the first event and every event with a gap above 30 minutes. Then add up the flags.
```sql
WITH g AS (
  SELECT user_id, (julianday(event_ts) - julianday(LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts))) * 1440 AS gap
  FROM events
)
SELECT user_id, SUM(CASE WHEN gap IS NULL OR gap > 30 THEN 1 ELSE 0 END) FROM g GROUP BY user_id;
```
### Order value at the price of the day | Hard | as-of join
Return order_id and the total of quantity times the price valid on the order date.
HINT: Use `LEAD(valid_from)` to get the end of each price range. Make the end exclusive.
```sql
WITH p AS (SELECT *, LEAD(valid_from) OVER (PARTITION BY product ORDER BY valid_from) AS valid_to FROM prices)
SELECT o.order_id, SUM(i.qty * p.price)
FROM orders o JOIN order_items i ON i.order_id = o.order_id
JOIN p ON p.product = i.product AND o.order_date >= p.valid_from
     AND (o.order_date < p.valid_to OR p.valid_to IS NULL)
GROUP BY o.order_id;
```
### Everyone under Asha | Hard | recursion
Return the name and level of everyone below Asha. Direct reports are level 1.
HINT: Start with people whose manager is Asha. A recursive query that never stops freezes the tab, so add a depth limit.
```sql
WITH RECURSIVE r AS (
  SELECT emp_id, name, 1 AS lvl FROM employees
  WHERE manager_id = (SELECT emp_id FROM employees WHERE name = 'Asha')
  UNION ALL
  SELECT e.emp_id, e.name, r.lvl + 1 FROM employees e JOIN r ON e.manager_id = r.emp_id WHERE r.lvl < 10
)
SELECT name, lvl FROM r;
```
### Build SCD2 ranges | Hard | SCD2
From `customer_updates`, return customer_id, city, valid_from and valid_to with one row per change of city. The current row has a NULL valid_to.
HINT: Keep a row only when the city differs from the previous one. Then apply `LEAD` to the rows that are left.
```sql
WITH c AS (
  SELECT *, LAG(city) OVER (PARTITION BY customer_id ORDER BY updated_at) AS prev FROM customer_updates
), k AS (SELECT * FROM c WHERE prev IS NULL OR prev <> city)
SELECT customer_id, city, updated_at AS valid_from,
       LEAD(updated_at) OVER (PARTITION BY customer_id ORDER BY updated_at) AS valid_to
FROM k;
```
