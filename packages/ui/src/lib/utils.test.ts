import { expect, it } from "vitest";
import { cn } from "./utils";

it("调用方可以覆盖主题圆角", () => {
  expect(cn("rounded-circle", "rounded-[3px]")).toBe("rounded-[3px]");
  expect(cn("rounded-sm", "rounded-pill")).toBe("rounded-pill");
});

it("主题字号可以互相覆盖，同时保留按钮的文字颜色和显式字重", () => {
  expect(cn("text-primary-foreground font-semibold text-sm", "text-xxs")).toBe(
    "text-primary-foreground font-semibold text-xxs",
  );
  expect(cn("text-xxs text-control", "text-xs")).toBe("text-control text-xs");
});
