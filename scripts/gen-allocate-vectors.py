"""Regenerate src/lib/money/fixtures/sql-allocate-vectors.json from the real SQL private.allocate.

Run against a database that has the migrations applied (local Supabase):
    python3 scripts/gen-allocate-vectors.py "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
The TypeScript allocate() test then checks it gives identical results.
"""
import json
import random
import subprocess
import sys
import uuid

db = sys.argv[1]
random.seed(20261208)
vectors = []
for _ in range(300):
    n = random.randint(1, 12)
    kind = random.random()
    if kind < 0.3:
        weights = [1] * n  # equal splits: exercises tie-breaking
    elif kind < 0.5:
        weights = [random.choice([1, 2, 3]) for _ in range(n)]  # shares
    else:
        weights = [random.randint(1, 10 ** random.randint(1, 9)) for _ in range(n)]
    total = random.randint(1, 10 ** random.randint(1, 15))
    if random.random() < 0.25:  # refunds
        total, weights = -total, [-w for w in weights]
    seed = random.choice([0, 1, 2, random.randint(0, 50), int(uuid.UUID(int=random.getrandbits(128)).hex[:8], 16)])
    vectors.append((total, weights, seed))

values = ",".join(f"({i},{t}::bigint,array{w}::bigint[],{s}::bigint)" for i, (t, w, s) in enumerate(vectors))
sql = (
    "select json_agg(json_build_object('total',t,'weights',w,'seed',s,'result',private.allocate(t,w,s)) order by i)"
    f" from (values {values}) x(i,t,w,s);"
)
out = subprocess.run(["psql", db, "-At", "-c", sql], capture_output=True, text=True, check=True).stdout
data = json.loads(out)
with open("src/lib/money/fixtures/sql-allocate-vectors.json", "w") as f:
    f.write(json.dumps(data, separators=(",", ":")) + "\n")
print(f"wrote {len(data)} vectors")
