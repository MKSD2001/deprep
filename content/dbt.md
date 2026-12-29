# dbt | Platforms | Models, refs, incremental logic, tests, snapshots, macros and CI: the T in ELT.
## LESSONS
### What dbt does
dbt turns `SELECT` statements into tables and views in your warehouse, in the right order. You write the logic. dbt writes the DDL, works out dependencies, runs tests and builds documentation. It does **not** extract or load data.
```jinja models/marts/fct_orders.sql
select
    o.order_id,
    o.customer_id,
    o.order_date,
    p.amount
from {{ ref('stg_orders') }} as o
left join {{ ref('stg_payments') }} as p using (order_id)
```
- `ref()` points to another model. It builds the dependency graph (DAG) and picks the right schema in each environment.
- `source()` points to raw tables that something else loads.

dbt Core is the open source command line tool. The dbt platform (dbt Cloud) adds scheduling, an IDE and CI. **Fusion** is the newer engine, written in Rust, which parses faster and understands your SQL.
### Project layers
| Layer | Prefix | Job | Usual type |
|---|---|---|---|
| Staging | `stg_` | One model per source table: rename, cast, light cleaning | view |
| Intermediate | `int_` | Reusable joins and logic | view or ephemeral |
| Marts | `fct_`, `dim_` | Business tables people query | table or incremental |

Only staging models use `source()`. Everything after that uses `ref()`. A source change then touches one file.
```yaml models/staging/_sources.yml
sources:
  - name: shop
    schema: raw_shop
    tables:
      - name: orders
        loaded_at_field: loaded_at
        config:
          freshness:
            warn_after: {count: 12, period: hour}
            error_after: {count: 24, period: hour}
```
### Materializations
| Type | What it builds | Use for |
|---|---|---|
| `view` | A view | Light logic, staging |
| `table` | Full rebuild every run | Small to medium marts |
| `incremental` | Adds or updates only new rows | Large facts |
| `ephemeral` | A CTE inside other models | Tiny shared logic |
| `materialized_view` | A warehouse-managed view | Where the adapter supports it |

Snowflake also has `dynamic_table`. Start with a view, move to a table when it is slow to query, and to incremental when it is slow to build.
### Incremental models
```jinja Merge with a lookback
{{ config(
    materialized='incremental',
    unique_key='order_id',
    incremental_strategy='merge',
    on_schema_change='append_new_columns'
) }}

select order_id, customer_id, status, amount, updated_at
from {{ ref('stg_orders') }}

{% if is_incremental() %}
where updated_at >= (
    select dateadd(day, -3, max(updated_at)) from {{ this }}
)
{% endif %}
```
- `is_incremental()` is true only when the table exists, the model is incremental, and you did not pass `--full-refresh`.
- `{{ this }}` is the table as it exists now.
- The 3-day lookback picks up late rows. `unique_key` stops them from becoming duplicates.

| Strategy | How it works |
|---|---|
| `append` | Inserts only. Duplicates are possible |
| `merge` | Upserts on `unique_key` |
| `delete+insert` | Deletes matching keys, then inserts |
| `insert_overwrite` | Replaces whole partitions |
| `microbatch` | Splits by `event_time` into batches that can be retried (dbt 1.9+) |

Support differs by adapter, so check the docs for yours.
### Tests
```yaml models/marts/_marts.yml
models:
  - name: fct_orders
    columns:
      - name: order_id
        data_tests: [unique, not_null]
      - name: status
        data_tests:
          - accepted_values:
              arguments:
                values: ['paid', 'cancelled', 'refunded']
      - name: customer_id
        data_tests:
          - relationships:
              arguments:
                to: ref('dim_customers')
                field: customer_id
```
The `arguments:` level is for dbt 1.10.5 and later. Older versions put `values` and `to` directly under the test name.

- **Generic tests**: `unique`, `not_null`, `accepted_values`, `relationships`, plus packages.
- **Singular tests**: a SQL file in `tests/` that returns the bad rows. Zero rows means it passed.
- **Unit tests** (1.8+): check the logic with made-up input rows, without real data.
- `severity: warn` reports without stopping the build.

### Snapshots: SCD type 2
A snapshot compares the source with the last run and keeps every version.
```yaml snapshots/customers.yml (dbt 1.9+)
snapshots:
  - name: customers_snapshot
    relation: source('shop', 'customers')
    config:
      unique_key: customer_id
      strategy: timestamp
      updated_at: updated_at
```
- `timestamp` uses an update column. `check` compares a list of columns.
- dbt adds `dbt_valid_from` and `dbt_valid_to`. The current row has a NULL `dbt_valid_to` unless you set another value.
- It sees only the state at each run. Two changes between runs become one.

### Jinja, macros and packages
```jinja macros/cents_to_pounds.sql
{% macro cents_to_pounds(col) %}
    round({{ col }} / 100.0, 2)
{% endmacro %}

-- in a model: select {{ cents_to_pounds('amount_cents') }} as amount
```
```jinja A loop that writes SQL
select order_id,
{% for m in ['card', 'cash', 'voucher'] %}
  sum(case when method = '{{ m }}' then amount else 0 end) as {{ m }}_amount{{ "," if not loop.last }}
{% endfor %}
from {{ ref('stg_payments') }}
group by order_id
```
Run `dbt compile` to see the final SQL. Use `dbt_utils` before writing your own macro. Too much Jinja makes models hard to read.
### Commands, selection and CI
```bash The commands you use most
dbt build                          # models, tests, seeds and snapshots in order
dbt build --select fct_orders+     # this model and everything after it
dbt build --select +fct_orders     # this model and everything before it
dbt build --select tag:daily
dbt source freshness
```
```bash Slim CI: only what changed
dbt build --select state:modified+ --defer --state ./prod-artifacts
```
`state:modified+` picks changed models and what depends on them. `--defer` reads unchanged parents from production, so CI does not rebuild them. It needs the production `manifest.json`.
## CHEAT
### Jinja
Another model :: `{{ ref('model') }}`
Raw table :: `{{ source('src', 'table') }}`
This table :: `{{ this }}`
Only on incremental runs :: `{% if is_incremental() %}`
Environment :: `{{ target.name }}`
Variable :: `{{ var('start_date', '2024-01-01') }}`
Comment :: `{# not in compiled SQL #}`
### Selection
Model and children :: `--select m+`
Parents and model :: `--select +m`
One level only :: `--select 1+m+1`
By folder :: `--select marts.finance`
Changed only :: `--select state:modified+`
Leave out :: `--exclude tag:slow`
### Commands
Run and test in order :: `dbt build`
Rebuild an incremental :: `dbt build --select m --full-refresh`
Retry failed nodes :: `dbt retry`
Install packages :: `dbt deps`
Load CSV files :: `dbt seed`
Check connection :: `dbt debug`
### Files
Project settings :: `dbt_project.yml`
Connections :: `profiles.yml` (keep it out of Git if it holds secrets)
Full graph :: `target/manifest.json`
Results and timings :: `target/run_results.json`
## TRAPS
### Hard-coded table names
```jinja
select * from prod_db.marts.dim_customers
```
WHY: dbt cannot see the dependency, so the run order may be wrong. Your development run also reads production.
RIGHT
```jinja
select * from {{ ref('dim_customers') }}
```
### Incremental without unique_key
```jinja
{{ config(materialized='incremental') }}
select * from {{ ref('stg_orders') }}
{% if is_incremental() %} where updated_at >= (select max(updated_at) from {{ this }}) {% endif %}
```
WHY: Updated rows are added again rather than replaced, and `>=` loads the last timestamp twice.
RIGHT
```jinja
{{ config(materialized='incremental', unique_key='order_id') }}
```
### max(updated_at) with no lookback
```jinja
where updated_at > (select max(updated_at) from {{ this }})
```
WHY: Rows that arrive late with an older timestamp are never loaded.
RIGHT
```jinja
where updated_at >= (select dateadd(day, -3, max(updated_at)) from {{ this }})
-- together with unique_key
```
### Changing logic in an incremental model
```bash
dbt build --select fct_orders      # after changing a calculation
```
WHY: Only new rows get the new logic. Old rows keep the old result and the table is now mixed.
RIGHT
```bash
dbt build --select fct_orders --full-refresh
```
### dbt run without tests
```bash
dbt run && dbt test
```
WHY: All models are built before any test runs, so bad data has already reached the marts.
RIGHT
```bash
dbt build    # a failed test stops the models after it
```
### A NULL unique_key
```jinja
unique_key=['order_id', 'region']   -- region can be NULL
```
WHY: NULL does not equal NULL in the merge, so those rows are inserted again on every run.
RIGHT
```jinja
{{ dbt_utils.generate_surrogate_key(['order_id', 'region']) }} as order_key
-- unique_key='order_key'
```
## QA
Q: What is dbt and where does it fit?
It is the transformation layer in ELT. Data is loaded first by another tool. dbt runs SQL inside the warehouse and adds dependencies, tests, documentation and version control.
Q: What is the difference between ref and source?
`source` names raw tables that dbt does not build, and supports freshness checks. `ref` names models that dbt builds, and creates the DAG. Use `source` only in staging.
Q: View, table or incremental: how do you choose?
Start with a view. Use a table when queries on it are slow. Use incremental when a full rebuild takes too long or costs too much, because incremental adds complexity and risk.
Q: How do incremental models work?
The first run builds the whole table. Later runs filter to new rows with `is_incremental()` and apply a strategy such as `merge` on the `unique_key`. `--full-refresh` rebuilds everything.
Q: How do you handle late-arriving data?
Add a lookback window and a `unique_key`, so reprocessing does not duplicate rows. For event data, `microbatch` has a `lookback` setting. Some teams also schedule a full refresh, for example weekly.
Q: How do you test a dbt project?
- `unique` and `not_null` on every primary key.
- `relationships` on foreign keys and `accepted_values` on statuses.
- Singular tests for business rules, such as no negative revenue.
- Unit tests for tricky logic.
- Source freshness, so stale data is noticed.
Q: How do snapshots work, and what are the limits?
They record SCD type 2 history by comparing the source with the stored version at each run. They miss changes between runs, and history cannot be rebuilt if you drop the table. Protect them and run them often enough.
Q: What is an ephemeral model?
One that is not built in the warehouse. dbt puts its SQL into the models that use it as a CTE. You cannot query it directly, and using it widely makes debugging harder.
Q: How would you set up CI for dbt?
On each pull request, build changed models and their children in a temporary schema with `state:modified+` and `--defer`. Run the tests, then merge. Production runs from the main branch and saves its manifest for the next comparison.
Q: A dbt run became slow. What do you do?
Read `run_results.json` to find the slowest models. Check their query plans. Then reduce the scanned data, move repeated logic into a table, make large facts incremental, and raise `threads` if the warehouse has room.
Q: What is a model contract?
An agreed list of columns and types for a model, set with `contract: {enforced: true}`. The build fails if the output does not match. Use it for tables that other teams rely on.
Q: How do you organise a large project?
Staging, intermediate and marts, with marts split by business area. Clear names, one YAML file per folder, tests on keys, and exposures for dashboards. Very large companies split into several projects.
## QUIZ
? What does `ref()` give you?
- Faster SQL
+ The dependency graph and the right schema per environment
- A copy of the table
- A primary key
> dbt uses it to work out the run order.
? When is `is_incremental()` false?
- On every scheduled run
+ On the first run or with `--full-refresh`
- When there are no new rows
- When a test fails
> The table does not exist yet, or you asked for a rebuild.
? A singular test query returns 3 rows. What is the result?
- Pass
+ Fail
- Skipped
- It depends on the warehouse
> A data test selects bad rows, so any row is a failure.
? Which strategy only adds rows?
- `merge`
- `delete+insert`
+ `append`
- `insert_overwrite`
> It never checks for existing keys.
? What does `--select fct_orders+` build?
- Only `fct_orders`
- `fct_orders` and its parents
+ `fct_orders` and everything that depends on it
- The whole project
> A plus sign after the name means children. Before it means parents.
? Which feature tracks SCD type 2 history?
- Seeds
- Exposures
+ Snapshots
- Sources
> It adds valid-from and valid-to columns.
? Why use `dbt build` instead of `dbt run` then `dbt test`?
- It is always cheaper
+ A failed test stops the models that depend on it
- It skips tests
- It needs no warehouse
> Tests run right after each model.
? Where should `source()` appear?
- In every model
+ In staging models
- In marts only
- In macros only
> Then a source change affects only one place.
? What does `--defer` do in CI?
- Delays the run
+ Uses production versions of models you did not build
- Skips failed tests
- Runs at night
> Only changed models need building.
