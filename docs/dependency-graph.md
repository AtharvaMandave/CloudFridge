# Dependency Graph & Impact Analysis

This document describes the pure TypeScript dependency graph and removal-impact analysis module implemented in [dependencyGraph.ts](file:///d:/cloudfridge/server/src/analysis/dependencyGraph.ts).

## Edge Direction & Semantics

A directed edge **`A -> B`** means:

> Service **`A`** depends on service **`B`**.

When evaluating the potential removal of target service **`B`**, SunsetOps traverses the **reverse dependency graph** (`B -> [A, ...]`) to discover every service that directly or transitively depends on `B`.

## Data Structures

| Structure                  | Representation                       | Purpose                                                                                                           |
| -------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Forward adjacency list     | `Map<string, string[]>`              | Maps each service `A` to sorted dependencies `[B, ...]` it relies on. Used for cycle detection.                   |
| Reverse adjacency list     | `Map<string, string[]>`              | Maps each service `B` to sorted consumers `[A, ...]` that depend on it. Used for removal-impact BFS.              |
| Registered & all node sets | `Set<string>`                        | Distinguishes registered services from dangling edge-only references and computes unaffected registered services. |
| Edge deduplication set     | `Set<string>`                        | Deduplicates repeated `(source, target)` declarations and counts duplicates cleanly.                              |
| BFS queue & head pointer   | `string[]` + `head: number`          | Provides amortized `O(1)` dequeues (avoiding `O(n)` `Array.prototype.shift()` on large graphs).                   |
| Visited & parent maps      | `Set<string>`, `Map<string, string>` | Prevents infinite loops on cycles/self-references and reconstructs deterministic shortest dependency paths.       |

## Algorithms

### 1. Graph Construction (`buildDependencyGraph`)

1. Registers all services in `registeredServiceIds`, `servicesById`, `allNodeIds`, and empty forward/reverse adjacency entries.
2. Iterates declared dependency edges `(serviceId -> dependencyId)`:
   - Deduplicates repeated edges.
   - Records self-references (`source === target`) in `selfReferences`.
   - Adds `target` to `adjacencyList.get(source)` and `source` to `reverseAdjacencyList.get(target)`.
3. Sorts each adjacency list lexicographically so traversal order and shortest-path tie breaking are deterministic.

### 2. Reverse BFS Impact Analysis (`analyzeRemovalImpact`)

1. Checks whether `targetServiceId` exists in `allNodeIds`. Unknown targets return `targetExists: false` with empty affected lists and all registered services marked unaffected (the REST endpoint maps this to HTTP `404`).
2. Initializes `visited = { target }`, `distance[target] = 0`, and `queue = [target]`.
3. Pops nodes using `queue[head++]` and expands `reverseAdjacencyList.get(current)`.
4. For each unvisited consumer `u`:
   - Marks `u` visited immediately upon discovery.
   - Sets `distance[u] = distance[current] + 1` and `parentTowardTarget[u] = current`.
   - Classifies `u` as **`direct`** if `distance === 1`, else **`indirect`**.
   - Reconstructs the consumer-to-target shortest path (e.g., `['D', 'A', 'B']`) and produces a human-readable explanation.
5. **Direct-over-indirect invariant**: Because BFS visits all distance-1 neighbors before any distance-2+ neighbors, a service reachable both directly (`C -> B`) and indirectly (`C -> A -> B`) is always classified as **`direct`** and counted **once**.
6. Computes `unaffectedRegisteredServices` as all registered services excluding the target and every visited dependent.

### 3. Circular Dependency Detection (`detectCircularDependencies`)

- Uses an **iterative 3-color DFS** (`0 = unvisited`, `1 = visiting / on active path`, `2 = visited`) over the forward adjacency list.
- Avoids recursion so deep dependency chains cannot overflow the JavaScript call stack.
- Canonicalizes each cycle by rotating to its lexicographically smallest node ID and deduplicates identical cycles (including self-loops such as `['A', 'A']`).

### 4. React Flow Projection (`toReactFlowGraph`)

- Emits React Flow-compatible `nodes` (`id`, `type: 'service'`, deterministic non-overlapping `position`, rich `data`) and `edges` (`id`, `source`, `target`, `label`, `animated`, `data`).
- When passed a `RemovalImpactAnalysis`, tags each node's `impactRole` (`target`, `direct`, `indirect`, `unaffected`) and highlights edges belonging to shortest impact paths and cycles.

## REST API Endpoints

| Method | Endpoint                       | Description                                                                                                                                                                                                                               |
| ------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/graph`                   | Returns adjacency lists, reverse adjacency lists, cycles, self-references, summary metrics, and React Flow nodes/edges.                                                                                                                   |
| `GET`  | `/api/graph/impact/:serviceId` | Validates `:serviceId` with Zod, analyzes potential removal impact, and returns direct/indirect dependents with explanations, unaffected registered services, and highlighted React Flow data (`404` if unknown, `400` if invalid param). |

### MongoDB Query Efficiency

`mongooseGraphDataLoader` loads the entire catalog and declared dependencies in **exactly two batched `.lean()` queries executed in parallel** (`Promise.all([Service.find(...).lean(), Dependency.find(...).lean()])`), avoiding per-node N+1 queries.

## Time & Space Complexity

Let `V` be the number of unique service nodes, `E` the number of declared dependency edges, and `d` the average node degree:

| Operation                    | Time Complexity                                                                      | Space Complexity                                  |
| ---------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `buildDependencyGraph`       | `O(V + E log d)` (sorting adjacency lists for determinism)                           | `O(V + E)`                                        |
| `analyzeRemovalImpact` (BFS) | `O(V + E)`                                                                           | `O(V)` working state (`O(V + E)` including graph) |
| `detectCircularDependencies` | `O(V + E)` traversal + cycle canonicalization proportional to reported cycle lengths | `O(V)`                                            |
| `toReactFlowGraph`           | `O(V + E)`                                                                           | `O(V + E)`                                        |

## Limitations

1. **Declared Relationships Only**: The graph reflects _potential_ impact based strictly on declared dependencies stored in MongoDB. It does **not** detect undeclared runtime callers, dynamic service discovery, reflection-based calls, or unknown external consumers.
2. **Single Shortest Path per Service**: Multiple-path detection deduplicates nodes and reports one deterministic shortest path per impacted service. Enumerating all simple paths is intentionally avoided because it is exponential in the worst case.
3. **Cycle Enumeration Scope**: 3-color DFS detects cycles encountered along the spanning tree back-edges without enumerating all overlapping elementary cycles (which can be exponential on dense graphs).
4. **Workspace Scoping**: Current Mongoose models represent a single workspace catalog (no `projectId` partitioning yet).
5. **Layout Coordinates**: `toReactFlowGraph` provides clean deterministic column positions suitable as initial React Flow layout coordinates; automatic force/hierarchical layout (e.g., Dagre/ELK) can be layered in on the frontend.
