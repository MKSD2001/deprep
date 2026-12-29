CREATE TABLE departments(dept_id INTEGER, dept_name TEXT);
INSERT INTO departments VALUES (10,'Data'),(20,'Finance'),(30,'Sales'),(40,'Legal');

CREATE TABLE employees(emp_id INTEGER, name TEXT, dept_id INTEGER, manager_id INTEGER, salary INTEGER, hire_date TEXT);
INSERT INTO employees VALUES
(1,'Asha',10,NULL,150,'2019-01-10'),(2,'Ben',10,1,120,'2020-03-15'),(3,'Chen',10,1,120,'2021-06-01'),
(4,'Dina',10,2,90,'2022-02-20'),(5,'Eli',20,1,130,'2019-07-01'),(6,'Farah',20,5,95,'2021-09-12'),
(7,'Gus',20,5,95,'2022-11-05'),(8,'Hana',30,1,110,'2020-05-23'),(9,'Ivan',30,8,125,'2021-01-18'),
(10,'Jo',NULL,8,70,'2023-04-02');

CREATE TABLE customers(customer_id INTEGER, name TEXT, country TEXT, signup_date TEXT);
INSERT INTO customers VALUES
(1,'Acme','UK','2024-01-05'),(2,'Bolt','US','2024-01-20'),(3,'Crux','UK','2024-02-02'),
(4,'Dune','IN','2024-02-14'),(5,'Echo','US','2024-03-01'),(6,'Flux','IN','2024-03-09');

CREATE TABLE orders(order_id INTEGER, customer_id INTEGER, order_date TEXT, status TEXT, amount INTEGER);
INSERT INTO orders VALUES
(101,1,'2024-01-10','paid',200),(102,1,'2024-02-11','paid',150),(103,2,'2024-01-25','cancelled',300),
(104,2,'2024-02-15','paid',100),(105,3,'2024-02-20','paid',250),(106,1,'2024-03-05','paid',300),
(107,3,'2024-03-12','refunded',80),(108,4,'2024-03-15','paid',500),(109,2,'2024-03-20','paid',220),
(110,NULL,'2024-03-22','paid',60);

CREATE TABLE order_items(order_id INTEGER, product TEXT, qty INTEGER);
INSERT INTO order_items VALUES
(101,'pen',10),(101,'book',2),(102,'pen',5),(103,'desk',1),(104,'book',4),(105,'desk',1),
(105,'pen',3),(106,'book',6),(108,'desk',2),(109,'pen',20),(109,'book',1);

CREATE TABLE prices(product TEXT, valid_from TEXT, price INTEGER);
INSERT INTO prices VALUES
('pen','2024-01-01',2),('pen','2024-03-01',3),('book','2024-01-01',12),('book','2024-02-15',15),('desk','2024-01-01',200);

CREATE TABLE logins(user_id INTEGER, login_date TEXT);
INSERT INTO logins VALUES
(1,'2024-03-01'),(1,'2024-03-02'),(1,'2024-03-03'),(1,'2024-03-06'),(1,'2024-03-07'),
(2,'2024-03-01'),(2,'2024-03-03'),(2,'2024-03-03'),(2,'2024-03-04'),
(3,'2024-03-05'),(3,'2024-03-06'),(3,'2024-03-07'),(3,'2024-03-08');

CREATE TABLE events(user_id INTEGER, event_ts TEXT, event_type TEXT);
INSERT INTO events VALUES
(1,'2024-03-01 09:00:00','view'),(1,'2024-03-01 09:10:00','cart'),(1,'2024-03-01 09:25:00','buy'),
(1,'2024-03-01 11:00:00','view'),(1,'2024-03-01 11:05:00','view'),
(2,'2024-03-01 10:00:00','view'),(2,'2024-03-01 10:45:00','view'),(2,'2024-03-01 10:50:00','cart'),
(3,'2024-03-02 08:00:00','view');

CREATE TABLE customer_updates(customer_id INTEGER, city TEXT, updated_at TEXT);
INSERT INTO customer_updates VALUES
(1,'London','2024-01-05'),(1,'London','2024-01-20'),(1,'Leeds','2024-03-01'),
(2,'Boston','2024-01-20'),(2,'Austin','2024-02-10'),(3,'York','2024-02-02'),(3,'York','2024-02-02');
