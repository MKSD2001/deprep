? How many rows does this return? The table has 6 customers, and one order has a NULL customer_id.
```sql run
SELECT COUNT(*) FROM customers
WHERE customer_id NOT IN (SELECT customer_id FROM orders);
```
+ 0
- 2
- 4
- 6
> `NOT IN` with a NULL in the list can never be TRUE, so every row is dropped. `NOT EXISTS` gives the right answer, 2.
? There are 10 employees. Jo has no department. What does this count?
```sql run
SELECT COUNT(*) FROM employees WHERE dept_id <> 10;
```
- 6
+ 5
- 4
- 9
> Four people are in department 10. For Jo, `NULL <> 10` is UNKNOWN, so Jo is dropped too.
? All 6 customers are on the left side. How many rows are left?
```sql run
SELECT COUNT(*) FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'cancelled';
```
- 6
+ 1
- 3
- 0
> The `WHERE` on the right table removes the NULL rows, so the left join behaves like an inner join. Move the filter into `ON`.
? Order 101 is worth 200 and has two item lines. What total comes back?
```sql run
SELECT SUM(o.amount) FROM orders o
JOIN order_items i ON i.order_id = o.order_id
WHERE o.order_id = 101;
```
- 200
+ 400
- 100
- NULL
> The join repeats the order once per item line, so its amount is added twice. This is join fan-out.
? What does integer division give here?
```sql run
SELECT 3 / 4 * 100;
```
- 75
+ 0
- 0.75
- 100
> `3 / 4` is 0 in SQLite, SQL Server and Fabric. Spark and Snowflake return a decimal. Write `100.0 * 3 / 4` to be safe everywhere.
