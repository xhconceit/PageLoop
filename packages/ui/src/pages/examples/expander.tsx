import { useState } from "react";
import { Expander, type SplitView } from "../../components/expander";
import { ExampleTable } from "./shared/example-table";

const views = ["both", "first", "second"] as const;
const visiblePanes: Record<SplitView, string> = {
  both: "第一栏和第二栏",
  first: "仅第一栏",
  second: "仅第二栏",
};
const splitTracks: Record<SplitView, string> = {
  both: "grid-rows-[1fr_1fr] desktop:grid-cols-[minmax(0,52fr)_auto_minmax(0,48fr)]",
  first: "grid-rows-[1fr_0fr] desktop:grid-cols-[minmax(0,100fr)_auto_minmax(0,0fr)]",
  second: "grid-rows-[0fr_1fr] desktop:grid-cols-[minmax(0,0fr)_auto_minmax(0,100fr)]",
};

function SplitExample({ initialView, interactive }: { initialView: SplitView; interactive: boolean }) {
  const [view, setView] = useState(initialView);
  const first = `split-${initialView}-first`;
  const second = `split-${initialView}-second`;

  return (
    <div role={interactive ? undefined : "img"} aria-label={interactive ? undefined : visiblePanes[view]}>
      <div inert={!interactive} aria-hidden={interactive ? undefined : true}
        className={`grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-md border border-control-border
          desktop:h-24 desktop:grid-rows-1 transition-[grid-template-columns,grid-template-rows] duration-normal ease-layout
          motion-reduce:transition-none ${splitTracks[view]}`}>
        <section id={first} aria-labelledby={`${first}-title`} inert={view === "second"}
          className="col-start-1 row-start-1 min-h-0 min-w-0 overflow-hidden bg-background">
          <h3 id={`${first}-title`} className="m-4 whitespace-nowrap text-xs text-muted-foreground">第一栏</h3>
        </section>
        <div className="relative col-start-2 row-start-1 row-span-2 grid place-items-center px-1.5 desktop:row-span-1
          before:absolute before:inset-y-0 before:border-s before:border-control-border">
          <Expander view={view} onViewChange={setView}
            firstPane={{ id: first, label: "第一栏" }} secondPane={{ id: second, label: "第二栏" }} className="relative" />
        </div>
        <section id={second} aria-labelledby={`${second}-title`} inert={view === "first"}
          className="col-start-1 row-start-2 min-h-0 min-w-0 overflow-hidden bg-practice-surface desktop:col-start-3 desktop:row-start-1">
          <h3 id={`${second}-title`} className="m-4 whitespace-nowrap text-xs text-muted-foreground">第二栏</h3>
        </section>
      </div>
    </div>
  );
}

export function ExpanderExamples() {
  const [defaultView] = useState<SplitView>(() =>
    window.matchMedia("(min-width: 960px)").matches ? "both" : "first");

  return (
    <section id="split-handle-title" aria-labelledby="expander-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="expander-title" className="text-lg">
        <span id="split-view-controls-title" className="scroll-mt-14 md:scroll-mt-0">Expander 分栏显隐控件</span>
      </h2>
      <ExampleTable label="分栏视图状态" columns={["view", "分栏"]}>
        {views.map((view) => (
          <tr key={view}>
            <th scope="row" className="w-1 whitespace-nowrap"><code>{view}</code></th>
            <td><SplitExample initialView={view} interactive={view === defaultView} /></td>
          </tr>
        ))}
      </ExampleTable>
    </section>
  );
}
