export interface ListTreeItem<Row> {
  readonly row: Row;
  readonly children: ReadonlyArray<ListTreeItem<Row>>;
}

/**
 * Nests rows under the row their parent key names, keeping the list's order: a parent stays where
 * it was and its children follow it in their own order. A row whose parent is not listed stays put.
 */
export function nestListRows<Row>(
  rows: ReadonlyArray<Row>,
  keyOf: (row: Row) => string,
  parentKeyOf: (row: Row) => string | undefined,
): ReadonlyArray<ListTreeItem<Row>> {
  const listed = new Set(rows.map((row) => keyOf(row)));
  const roots: Row[] = [];
  const childrenOf = new Map<string, Row[]>();
  for (const row of rows) {
    const parentKey = parentKeyOf(row);
    if (parentKey === undefined || parentKey === keyOf(row) || !listed.has(parentKey)) {
      roots.push(row);
      continue;
    }
    const siblings = childrenOf.get(parentKey);
    if (siblings) siblings.push(row);
    else childrenOf.set(parentKey, [row]);
  }

  const placed = new Set<string>();
  const place = (row: Row): ReadonlyArray<ListTreeItem<Row>> => {
    const key = keyOf(row);
    if (placed.has(key)) return [];
    placed.add(key);
    return [{ row, children: (childrenOf.get(key) ?? []).flatMap(place) }];
  };
  // Rows whose parents only lead back to themselves still show, at the top level.
  return [...roots.flatMap(place), ...rows.flatMap(place)];
}
