# Python | Code | The Python a data engineer is tested on: data structures, generators, files, errors and clean functions.
## LESSONS
### Pick the right container
Most coding questions get easy once you choose the right structure.

| Need | Use | Lookup |
|---|---|---|
| Keep order, access by index | `list` | O(n) search |
| Unique items, fast membership | `set` | O(1) average |
| Key to value | `dict` | O(1) average |
| Count things | `Counter` | O(1) average |
| Group things | `defaultdict(list)` | O(1) average |
| Queue from both ends | `deque` | O(1) at the ends |
| Fixed record, usable as a key | `tuple` | |

```python Count and group
from collections import Counter, defaultdict

words = ["etl", "sql", "etl", "dbt"]
print(Counter(words).most_common(1))      # [('etl', 2)]

rows = [("UK", 10), ("US", 5), ("UK", 7)]
by_country = defaultdict(list)
for country, amount in rows:
    by_country[country].append(amount)
print(dict(by_country))                   # {'UK': [10, 7], 'US': [5]}
```
### Comprehensions and sorting
```python Filter, build, sort
orders = [{"id": 1, "amt": 50}, {"id": 2, "amt": 90}, {"id": 3, "amt": 90}]

big = [o["id"] for o in orders if o["amt"] > 60]
lookup = {o["id"]: o for o in orders}
ranked = sorted(orders, key=lambda o: (-o["amt"], o["id"]))

print(big)                                # [2, 3]
print([o["id"] for o in ranked])          # [2, 3, 1]
```
- `sorted()` returns a new list. `list.sort()` changes the list and returns `None`.
- Python's sort is stable, so equal items keep their order.
### Generators: big files in small memory
A generator hands over one item at a time. Use it when the data may not fit in memory.
```python Batches from any iterable
def batches(items, size):
    batch = []
    for item in items:
        batch.append(item)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:               # do not lose the last part
        yield batch

print(list(batches(range(7), 3)))         # [[0, 1, 2], [3, 4, 5], [6]]
```
```python Read a file line by line
def read_lines(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            yield line.rstrip("\n")
```
A generator can be read only once. After that it is empty.
### Errors, retries and logging
Catch the errors you can handle and let the rest fail loudly. Retry only temporary failures, and wait longer each time.
```python Retry with backoff
import time, logging

log = logging.getLogger(__name__)

def retry(func, attempts=3, base_delay=1.0, errors=(ConnectionError, TimeoutError)):
    for n in range(1, attempts + 1):
        try:
            return func()
        except errors as e:
            if n == attempts:
                raise
            delay = base_delay * 2 ** (n - 1)
            log.warning("attempt %s failed: %s. Waiting %ss", n, e, delay)
            time.sleep(delay)
```
- `raise` with nothing after it keeps the original traceback.
- `finally` always runs. A `with` block is the cleaner way to close files and connections.
- Retried work must be **idempotent**: running it twice gives the same result as once.
### Functions, decorators and classes
```python A timing decorator
import functools, time

def timed(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            print(f"{func.__name__} took {time.perf_counter() - start:.3f}s")
    return wrapper

@timed
def load(n):
    return sum(range(n))

load(1000)
```
```python A small config class
from dataclasses import dataclass, field

@dataclass(frozen=True)
class JobConfig:
    source: str
    target: str
    keys: list[str] = field(default_factory=list)

cfg = JobConfig("raw.orders", "silver.orders", ["order_id"])
```
### Threads, processes and async
- **I/O bound** work (APIs, databases, files): use threads or `asyncio`. The program is mostly waiting.
- **CPU bound** work (parsing, maths): use processes, or push it to Spark, NumPy or the warehouse.
- In the standard CPython build, the **GIL** lets one thread run Python code at a time. Threads still help with waiting. A free-threaded build exists, but it is not the default.

```python Call APIs in parallel
from concurrent.futures import ThreadPoolExecutor

def fetch(page):
    return page * 10          # imagine an HTTP call

with ThreadPoolExecutor(max_workers=4) as pool:
    print(list(pool.map(fetch, range(4))))   # [0, 10, 20, 30]
```
### pandas in five moves
```python Filter, join, group, dedupe, window
import pandas as pd

o = pd.DataFrame({"id": [1, 2, 3], "cust": [1, 1, 2], "amt": [10, 20, 30]})
c = pd.DataFrame({"cust": [1, 2], "country": ["UK", "US"]})

j = o.merge(c, on="cust", how="left", validate="many_to_one")
g = j.groupby("country", as_index=False).agg(total=("amt", "sum"), orders=("id", "count"))
latest = o.sort_values("id").drop_duplicates("cust", keep="last")
o["running"] = o.groupby("cust")["amt"].cumsum()
print(g)
```
`validate="many_to_one"` raises an error if the right side has duplicate keys. It catches fan-out for you. For large files, read in chunks or select columns with `usecols`.
## CHEAT
### Everyday
Swap :: `a, b = b, a`
Index and value :: `for i, x in enumerate(items)`
Two lists together :: `zip(a, b, strict=True)`
Flatten :: `[x for sub in lists for x in sub]`
Dedupe, keep order :: `list(dict.fromkeys(items))`
Merge dicts :: `{**a, **b}` or `a | b`
Safe lookup :: `d.get(key, default)`
Any / all :: `any(x > 0 for x in xs)`
### Files
Read JSON :: `json.load(f)`; from text: `json.loads(s)`
JSON lines :: `[json.loads(l) for l in f]`
Read CSV as dicts :: `csv.DictReader(f)`
Paths :: `Path("data").glob("*.csv")`
### Dates
Parse :: `datetime.strptime(s, "%Y-%m-%d")`
Now in UTC :: `datetime.now(timezone.utc)`
Add days :: `d + timedelta(days=1)`
### Big O
`x in list` :: O(n)
`x in set`, `x in dict` :: O(1) average
Sort :: O(n log n)
`list.insert(0, x)`, `list.pop(0)` :: O(n). Use `deque`
## TRAPS
### Mutable default argument
```python
def add(item, items=[]):
    items.append(item)
    return items
```
WHY: The list is created once, when the function is defined. Every call shares it, so items pile up between calls.
RIGHT
```python
def add(item, items=None):
    items = [] if items is None else items
    items.append(item)
    return items
```
### Changing a list while looping over it
```python
for x in nums:
    if x < 0:
        nums.remove(x)
```
WHY: Removing an item shifts the rest, so the loop skips the next one.
RIGHT
```python
nums = [x for x in nums if x >= 0]
```
### is instead of ==
```python
if status is "paid": ...
```
WHY: `is` asks whether it is the same object, not the same value. It may work by luck with small cached values.
RIGHT
```python
if status == "paid": ...
if value is None: ...     # None is the case for "is"
```
### Catching everything and hiding it
```python
try:
    load()
except Exception:
    pass
```
WHY: The job looks successful and the data is missing. This is the worst kind of pipeline failure.
RIGHT
```python
try:
    load()
except ConnectionError:
    log.exception("load failed")
    raise
```
### Shallow copy of nested data
```python
b = a.copy()
b["tags"].append("new")   # also changes a
```
WHY: A shallow copy shares the inner objects.
RIGHT
```python
import copy
b = copy.deepcopy(a)
```
### Late binding in lambdas
```python
funcs = [lambda: i for i in range(3)]
print([f() for f in funcs])      # [2, 2, 2]
```
WHY: The lambda looks up `i` when it is called, after the loop has finished.
RIGHT
```python
funcs = [lambda i=i: i for i in range(3)]
print([f() for f in funcs])      # [0, 1, 2]
```
## QA
Q: List, tuple, set or dict: when do you use each?
A list is ordered and can change. A tuple is ordered and fixed, so it can be a dict key. A set holds unique items with fast membership checks. A dict maps keys to values and keeps insertion order.
Q: What is a generator and why use one?
A function with `yield` that produces values one at a time. Memory stays flat, so it suits large files, paged APIs and streams. It can be read only once.
Q: How would you process a 50 GB file on a laptop?
Stream it line by line or in chunks. Keep only running aggregates and write results as you go. If you need a global sort or join, use a tool that can spill to disk, such as DuckDB, or move to Spark.
Q: What is the GIL?
A lock in standard CPython that lets one thread run Python bytecode at a time. Threads still help with I/O, because the lock is released while waiting. For CPU work, use processes or native libraries.
Q: What does a decorator do?
It takes a function and returns a new one with added behaviour, such as timing, retry or logging. Use `functools.wraps` to keep the original name and docstring.
Q: What are *args and **kwargs?
`*args` collects extra positional arguments in a tuple. `**kwargs` collects extra named arguments in a dict. They are common in wrappers that pass everything through.
Q: How do you make a Python pipeline safe to re-run?
Write to a location decided by the run date and overwrite it, or merge on a key. Never append blindly. Save the watermark only after the load succeeds.
Q: How do you test data code?
Keep transformations as pure functions: data in, data out. Test them with small inputs in `pytest`, including NULLs, duplicates and empty input. Mock the network and keep a few integration tests for real connections.
Q: How do you handle secrets?
Read them from a secret manager or environment variables at run time. Never put them in code, notebooks or logs. On platforms, use Databricks secret scopes, Azure Key Vault or an equivalent.
Q: Find the first non-repeating character in a string.
Count first, then scan in order. O(n) time.
```python
from collections import Counter

def first_unique(s):
    counts = Counter(s)
    return next((ch for ch in s if counts[ch] == 1), None)

print(first_unique("swiss"))   # w
```
Q: Given a list of numbers, find two that add up to a target.
Remember what you have seen in a dict. One pass, O(n).
```python
def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return seen[target - n], i
        seen[n] = i
    return None

print(two_sum([2, 7, 11, 15], 9))   # (0, 1)
```
Q: Merge overlapping intervals.
Sort by start, then extend the last interval or add a new one.
```python
def merge(intervals):
    out = []
    for start, end in sorted(intervals):
        if out and start <= out[-1][1]:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out

print(merge([[1, 3], [2, 6], [8, 10]]))   # [[1, 6], [8, 10]]
```
Q: Flatten nested JSON into one level.
```python
def flatten(d, prefix=""):
    out = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, key + "."))
        else:
            out[key] = v
    return out

print(flatten({"id": 1, "geo": {"city": "Leeds", "pos": {"lat": 53.8}}}))
```
Then ask what to do with lists: keep them as JSON, or explode them into a child table.
## QUIZ
? What does this print?
```python
def f(x, a=[]):
    a.append(x)
    return a
f(1)
print(f(2))
```
- [2]
+ [1, 2]
- [1]
- An error
> The default list is shared between calls.
? What is the average cost of `x in my_set`?
+ O(1)
- O(n)
- O(log n)
- O(n log n)
> Sets use hashing.
? Which one reads a huge file without loading it all?
- `f.read()`
- `f.readlines()`
+ `for line in f:`
- `list(f)`
> A file object gives lines one at a time.
? What does `[1, 3, 2].sort()` return?
- [1, 2, 3]
+ None
- A generator
- [3, 2, 1]
> It sorts in place. `sorted()` returns a new list.
? You call 200 slow web APIs. What helps most?
- Multiprocessing
+ Threads or asyncio
- A faster CPU
- Recursion
> The time goes on waiting, so overlap the waits.
? What does `finally` do?
- Runs only on error
- Runs only on success
+ Always runs
- Stops the exception
> It is for clean-up. The exception still travels on unless you handle it.
? How do you remove duplicates from a list and keep the order?
- `set(items)`
- `sorted(set(items))`
+ `list(dict.fromkeys(items))`
- `items.unique()`
> Dicts keep insertion order. A set does not promise any order.
? What happens when you loop over the same generator a second time?
- It starts again
+ It gives nothing
- It raises TypeError
- It returns the last item
> Generators are used up after one pass.
? In pandas, how do you catch unexpected duplicate keys in a join?
- `how="inner"`
+ `validate="many_to_one"`
- `sort=True`
- `copy=False`
> `merge` raises an error if the right keys are not unique.
