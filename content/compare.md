## Platform at a glance
| | Snowflake | Databricks | Microsoft Fabric |
|---|---|---|---|
| Best known for | Simple SQL warehouse | Engineering and ML at scale | One SaaS suite with Power BI |
| Runs on | AWS, Azure, Google Cloud | AWS, Azure, Google Cloud | Azure |
| Main table format | Own format, plus Iceberg | Delta, plus Iceberg | Delta |
| Compute unit | Virtual warehouse | Cluster, SQL warehouse, serverless | Shared capacity |
| You pay for | Credits per second | DBUs, plus cloud machines if not serverless | Capacity units (F SKU) |
| Main languages | SQL, Python (Snowpark) | Python, SQL, Scala, R | T-SQL, Python, KQL, Power Query |
| Governance | Roles, Horizon | Unity Catalog | Workspace roles, Purview, OneLake security |
## The same job on each platform
| Job | Snowflake | Databricks | Microsoft Fabric |
|---|---|---|---|
| Load files in bulk | `COPY INTO` | `COPY INTO` | `COPY INTO`, Copy activity |
| Load files as they arrive | Snowpipe | Auto Loader | Pipeline with event trigger, Eventstream |
| Track row changes | Streams | Change Data Feed | Change Data Feed in the lakehouse |
| Declarative pipelines | Dynamic tables | Streaming tables, materialized views | Materialized lake views |
| Scheduling | Tasks | Lakeflow Jobs | Data pipelines |
| Data layout | Clustering key | Liquid clustering | V-Order, `OPTIMIZE` |
| Query old data | `AT` / `BEFORE` | `VERSION AS OF` | `VERSION AS OF` in Spark, `FOR TIMESTAMP AS OF` in the warehouse |
| Copy without data | `CLONE` | `SHALLOW CLONE` | `CLONE OF` in the warehouse, shortcuts |
| Share data | Secure Data Sharing | Delta Sharing | OneLake data sharing, shortcuts |
| Enforces primary keys | No (hybrid tables do) | No | No |
## SQL dialect differences
| Task | Snowflake | Databricks SQL | Fabric T-SQL |
|---|---|---|---|
| Filter on a window | `QUALIFY` | `QUALIFY` | CTE and `WHERE rn = 1` |
| First 10 rows | `LIMIT 10` | `LIMIT 10` | `TOP 10` |
| Add 7 days | `DATEADD(day, 7, d)` | `date_add(d, 7)` | `DATEADD(day, 7, d)` |
| Days between | `DATEDIFF(day, a, b)` | `datediff(b, a)` | `DATEDIFF(day, a, b)` |
| Start of month | `DATE_TRUNC('month', d)` | `DATE_TRUNC('month', d)` | `DATETRUNC(month, d)` |
| Join text | `a \|\| b` | `a \|\| b` | `CONCAT(a, b)` |
| List from rows | `LISTAGG(x, ',')` | `LISTAGG(x, ',')` or `array_join(collect_list(x), ',')` | `STRING_AGG(x, ',')` |
| Safe cast | `TRY_CAST(x AS INT)` | `TRY_CAST(x AS INT)` | `TRY_CAST(x AS INT)` |
| Read a JSON field | `col:a.b::STRING` | `col:a.b::STRING` | `JSON_VALUE(col, '$.a.b')` |
| Array to rows | `LATERAL FLATTEN` | `explode()` | `OPENJSON` with `CROSS APPLY` |
| `3 / 4` | 0.75 | 0.75 | 0 |
| Boolean values | `TRUE` / `FALSE` | `TRUE` / `FALSE` | `BIT`: 1 / 0 |
## Which one would you recommend?
Interviewers want your reasons, not a favourite.

- **Mostly SQL, small team, low admin:** Snowflake.
- **Heavy Spark, machine learning, streaming:** Databricks.
- **Power BI everywhere, Microsoft contracts:** Fabric.
- **Then check:** existing skills, cloud in use, data location, budget model and governance needs.

All three now overlap a lot. Skills and existing contracts often matter more than features. Products change often, so confirm details in the current docs before you quote them.
