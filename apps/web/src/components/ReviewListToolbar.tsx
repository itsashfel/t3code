import { T } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "./ui/button";
import { ToolbarGroup } from "./ui/group";
import { MenuTrigger } from "./ui/menu";

export function ReviewListToolbar({
  search,
  refresh,
  children,
}: {
  search: ReactNode;
  refresh: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container/review">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @min-[44rem]/review:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="min-w-0">{search}</div>
        <ToolbarGroup className="col-span-2 row-start-2 min-w-0 @min-[44rem]/review:col-span-1 @min-[44rem]/review:row-start-auto">
          {children}
        </ToolbarGroup>
        {refresh}
      </div>
    </div>
  );
}

export function ReviewFiltersTrigger({ count }: { count: number }) {
  return (
    <MenuTrigger render={<Button variant="ghost" size="toolbar-item" />}>
      <ListFilterIcon className="size-4" />
      <span className="max-w-24 truncate @max-[18rem]/review:sr-only">
        <T>Filters</T>
      </span>
      {count > 0 ? (
        <span className="rounded-full bg-toolbar-selected px-1.5 text-xs text-toolbar-selected-icon tabular-nums">
          {count}
        </span>
      ) : null}
    </MenuTrigger>
  );
}
