import type { ReactNode } from "react";
import { ExampleTable } from "./example-table";

const segmentedVariants = ["solid", "outline", "elevated"] as const;
const segmentedSizes = ["sm", "md"] as const;
const segmentedShapes = ["pill", "rect"] as const;
const segmentedDirections = [
  { orientation: "horizontal", label: "横排" },
  { orientation: "vertical", label: "竖排" },
] as const;

export type NavigationSample = {
  variant: (typeof segmentedVariants)[number];
  direction: (typeof segmentedDirections)[number];
  shape: (typeof segmentedShapes)[number];
  size: (typeof segmentedSizes)[number];
};

type TableProps = {
  label: string;
  renderSample: (props: NavigationSample) => ReactNode;
  renderDisabled?: (props: NavigationSample) => ReactNode;
};

export function NavigationTable({ label, renderSample, renderDisabled }: TableProps) {
  const rowsPerVariant = segmentedDirections.length * segmentedShapes.length;
  return (
    <ExampleTable
      samplesFirst
      label={label}
      columns={[
        "variant",
        "orientation",
        "shape",
        { label: "size", values: segmentedSizes },
        ...(renderDisabled ? ["disabled"] : []),
      ]}
      className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap"
      groups={segmentedVariants.map((variant) => ({
        key: variant,
        rows: segmentedDirections.flatMap((direction, directionIndex) =>
          segmentedShapes.map((shape, shapeIndex) => {
            const first = directionIndex === 0 && shapeIndex === 0;
            return (
              <tr key={`${direction.orientation}:${shape}`}>
                {first ? (
                  <th scope="rowgroup" rowSpan={rowsPerVariant} className="align-top">
                    <code>{variant}</code>
                  </th>
                ) : null}
                {shapeIndex === 0 && (
                  <th scope="row" rowSpan={segmentedShapes.length} className="align-top">
                    <code>{direction.orientation}</code>
                  </th>
                )}
                <th scope="row" className="font-normal">
                  <code>{shape}</code>
                </th>
                {segmentedSizes.map((size) => (
                  <td key={size}>{renderSample({ variant, direction, shape, size })}</td>
                ))}
                {first && renderDisabled ? (
                  <td rowSpan={rowsPerVariant} className="align-top">
                    {renderDisabled({ variant, direction, shape, size: "md" })}
                  </td>
                ) : null}
              </tr>
            );
          }),
        ),
      }))}
    />
  );
}
